import { parse, astVisitor, Statement } from 'pgsql-ast-parser';
import { getAllowedSchemaMap } from './semantic';

export interface SqlCheckResult {
  ok: boolean;
  safeSql?: string;
  reason?: string;
}

const MAX_ROWS = 10_000;

const ALLOWED_FUNCTIONS = new Set([
  // Aggregates & window
  'sum',
  'count',
  'avg',
  'min',
  'max',
  'array_agg',
  'string_agg',
  'row_number',
  'rank',
  'dense_rank',
  'lag',
  'lead',
  // Null / conditional / math
  'coalesce',
  'nullif',
  'greatest',
  'least',
  'round',
  'trunc',
  'abs',
  'ceil',
  'ceiling',
  'floor',
  'mod',
  'power',
  'sqrt',
  // Date / time
  'date_trunc',
  'date_part',
  'extract',
  'age',
  'to_char',
  'to_date',
  'to_timestamp',
  'make_date',
  'now',
  'current_date',
  'current_timestamp',
  // String
  'lower',
  'upper',
  'trim',
  'btrim',
  'ltrim',
  'rtrim',
  'substring',
  'substr',
  'concat',
  'length',
  'char_length',
  'replace',
  'split_part',
  // Array / type
  'any',
  'all',
  'unnest',
  'array_length',
  'cast',
]);

const BLOCKED_COLUMNS = new Set(['phone', 'email']);

/**
 * Validate AI-generated SQL using pgsql-ast-parser.
 * Enforces:
 * 1. Single statement, SELECT (or WITH ... SELECT) only.
 * 2. Only allowlisted public tables (plus CTE aliases).
 * 3. Only allowlisted columns; strictly blocks phone & email.
 * 4. Rejects SELECT * (allows COUNT(*)).
 * 5. Only allowlisted SQL functions (blocks pg_sleep, pg_read_file, etc.).
 * 6. Caps/wraps result to LIMIT 10000.
 */
export function checkSql(rawSql: string): SqlCheckResult {
  let trimmed = rawSql.trim().replace(/;+\s*$/, '');
  if (!trimmed) {
    return { ok: false, reason: 'Empty SQL query.' };
  }

  // Unwrap our own _bazaar_limited wrapper if re-validating an already-checked SQL
  const wrappedMatch = trimmed.match(
    /^SELECT\s+\*\s+FROM\s*\(\s*([\s\S]+?)\s*\)\s+AS\s+_bazaar_limited\s+LIMIT\s+\d+$/i
  );
  if (wrappedMatch) {
    trimmed = wrappedMatch[1].trim();
  }

  let astList: Statement[];
  try {
    astList = parse(trimmed);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Invalid SQL syntax';
    return { ok: false, reason: `SQL parse error: ${msg}` };
  }

  if (astList.length !== 1) {
    return {
      ok: false,
      reason: 'Only a single SQL statement is allowed (multi-statement rejected).',
    };
  }

  const stmt = astList[0];
  if (stmt.type !== 'select' && stmt.type !== 'with' && stmt.type !== 'union') {
    return {
      ok: false,
      reason: `Only SELECT queries are allowed (got ${stmt.type.toUpperCase()}).`,
    };
  }

  const allowedSchema = getAllowedSchemaMap();
  const cteNames = new Set<string>();
  const aliasToTable = new Map<string, string>();
  const referencedRealTables = new Set<string>();
  const selectAliases = new Set<string>();
  let violation: string | null = null;

  const fail = (msg: string) => {
    if (!violation) violation = msg;
  };

  // Pre-collect CTE names & SELECT output aliases so ORDER BY / HAVING / CTE refs work
  const preCollector = astVisitor((map) => ({
    with: (w) => {
      for (const cte of w.bind) {
        cteNames.add(cte.alias.name.toLowerCase());
      }
      map.super().with(w);
    },
    selection: (s) => {
      if (s.columns) {
        for (const col of s.columns) {
          if (col.alias?.name) {
            selectAliases.add(col.alias.name.toLowerCase());
          }
        }
      }
      map.super().selection(s);
    },
    fromTable: (t) => {
      const tName = t.name.name.toLowerCase();
      const alias = t.name.alias ? t.name.alias.toLowerCase() : tName;
      if (cteNames.has(tName)) {
        aliasToTable.set(alias, '__cte__');
      } else {
        aliasToTable.set(alias, tName);
      }
      map.super().fromTable(t);
    },
    fromStatement: (fs) => {
      if (fs.alias) {
        const aliasName = fs.alias.toLowerCase();
        cteNames.add(aliasName);
        aliasToTable.set(aliasName, '__cte__');
      }
      map.super().fromStatement(fs);
    },
  }));
  preCollector.statement(stmt);

  const validator = astVisitor((map) => ({
    statement: (s) => {
      if (
        s.type !== 'select' &&
        s.type !== 'with' &&
        s.type !== 'union'
      ) {
        fail(`Disallowed statement type: ${s.type}`);
        return;
      }
      map.super().statement(s);
    },
    fromTable: (t) => {
      const schema = t.name.schema?.toLowerCase();
      if (schema && schema !== 'public') {
        fail(`Disallowed schema "${t.name.schema}". Only public tables are allowed.`);
        return;
      }
      const tableName = t.name.name.toLowerCase();
      if (!cteNames.has(tableName)) {
        if (!allowedSchema.has(tableName)) {
          fail(`Table "${t.name.name}" is not in the allowed semantic schema.`);
          return;
        }
        referencedRealTables.add(tableName);
      }
      map.super().fromTable(t);
    },
    call: (c) => {
      const fnName = c.function.name.toLowerCase();
      if (!ALLOWED_FUNCTIONS.has(fnName)) {
        fail(`Function "${c.function.name}" is not allowed.`);
        return;
      }
      // Allow COUNT(*) specifically without triggering wildcard rejection
      if (fnName === 'count' && c.args.length === 1 && c.args[0].type === 'ref' && c.args[0].name === '*') {
        return;
      }
      map.super().call(c);
    },
    ref: (r) => {
      const colName = r.name.toLowerCase();
      if (colName === '*') {
        fail('SELECT * is not allowed. List explicit columns instead.');
        return;
      }
      if (BLOCKED_COLUMNS.has(colName)) {
        fail(`Column "${r.name}" is personal data (PII) and is strictly blocked.`);
        return;
      }
      if (r.table) {
        const qualifier = r.table.name.toLowerCase();
        const resolved = aliasToTable.get(qualifier) ?? qualifier;
        if (resolved !== '__cte__') {
          const allowedCols = allowedSchema.get(resolved);
          if (!allowedCols) {
            fail(`Unknown or disallowed table reference "${r.table.name}".`);
            return;
          }
          if (!allowedCols.has(colName)) {
            fail(`Column "${r.table.name}.${r.name}" is not in the allowed semantic schema.`);
            return;
          }
        }
      } else if (!selectAliases.has(colName)) {
        // Unqualified column: must belong to at least one referenced real table (unless CTE-only)
        if (referencedRealTables.size > 0 && cteNames.size === 0) {
          let found = false;
          for (const tbl of referencedRealTables) {
            if (allowedSchema.get(tbl)?.has(colName)) {
              found = true;
              break;
            }
          }
          if (!found) {
            fail(`Column "${r.name}" is not in the allowed semantic schema.`);
            return;
          }
        }
      }
      map.super().ref(r);
    },
  }));

  validator.statement(stmt);

  if (violation) {
    return { ok: false, reason: violation };
  }

  // Enforce LIMIT <= 10000
  const hasValidLimit = (() => {
    if (stmt.type === 'select' && stmt.limit?.limit?.type === 'integer') {
      return stmt.limit.limit.value <= MAX_ROWS;
    }
    return false;
  })();

  const safeSql = hasValidLimit
    ? trimmed
    : `SELECT * FROM (\n${trimmed}\n) AS _bazaar_limited LIMIT ${MAX_ROWS}`;

  return { ok: true, safeSql };
}
