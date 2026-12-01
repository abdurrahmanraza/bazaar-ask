import path from 'path';
import dotenv from 'dotenv';
import { Pool } from 'pg';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const readonlyConnectionString =
  process.env.READONLY_DATABASE_URL ||
  'postgresql://bazaar_readonly:bazaar_readonly_pass@localhost:5432/bazaar_ask';

/**
 * Dedicated PostgreSQL pool using the least-privilege bazaar_readonly role.
 * Enforces DB-level read-only access, 10s statement_timeout, and no PII columns.
 */
export const readonlyPool = new Pool({
  connectionString: readonlyConnectionString,
});

export interface ExecutionResult {
  rows: Record<string, unknown>[];
  columns: string[];
  rowCount: number;
  durationMs: number;
}

export async function executeReadonlySql(sql: string): Promise<ExecutionResult> {
  const start = Date.now();
  const result = await readonlyPool.query(sql);
  const durationMs = Date.now() - start;

  const columns = result.fields.map((f) => f.name);
  return {
    rows: result.rows as Record<string, unknown>[],
    columns,
    rowCount: result.rowCount ?? result.rows.length,
    durationMs,
  };
}
