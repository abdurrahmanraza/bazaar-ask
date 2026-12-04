import path from 'path';
import dotenv from 'dotenv';
import { Pool } from 'pg';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const appConnectionString =
  process.env.APP_DATABASE_URL ||
  'postgresql://bazaar_app:bazaar_app_pass@localhost:5432/bazaar_ask';

/**
 * Dedicated pool for app.* metadata tables (conversations, query_log, feedback, pins).
 */
export const appPool = new Pool({
  connectionString: appConnectionString,
});

let tablesEnsured = false;
export async function ensureAppTables(): Promise<void> {
  if (tablesEnsured) return;
  try {
    await appPool.query(`SELECT 1 FROM app.conversations LIMIT 1`);
    tablesEnsured = true;
  } catch {
    // Fallback: run migration with admin DATABASE_URL if available
    if (process.env.DATABASE_URL) {
      const adminPool = new Pool({ connectionString: process.env.DATABASE_URL });
      try {
        await adminPool.query(`
          CREATE TABLE IF NOT EXISTS app.conversations (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          );
          ALTER TABLE app.query_log ADD COLUMN IF NOT EXISTS result_json JSONB;
          GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA app TO bazaar_app;
        `);
        tablesEnsured = true;
      } catch (err) {
        console.error('ensureAppTables warning:', err);
      } finally {
        await adminPool.end();
      }
    }
  }
}

export async function upsertConversation(
  conversationId: string,
  firstQuestion: string
): Promise<void> {
  await ensureAppTables();
  const title =
    firstQuestion.length > 60
      ? `${firstQuestion.slice(0, 57)}...`
      : firstQuestion;
  await appPool.query(
    `INSERT INTO app.conversations (id, title)
     VALUES ($1, $2)
     ON CONFLICT (id) DO UPDATE SET updated_at = NOW()`,
    [conversationId, title]
  );
}

export interface ConversationTurn {
  question: string;
  sql?: string | null;
  status: string;
  explanation?: string | null;
}

export interface ConversationContext {
  question: string;
  sql: string;
  turns?: ConversationTurn[];
}

export async function getLastConversationContext(
  conversationId: string
): Promise<ConversationContext | undefined> {
  try {
    const res = await appPool.query(
      `SELECT question, sql_text, status,
              COALESCE(result_json->>'explanation', result_json->'clarification'->>'question') AS explanation
       FROM app.query_log
       WHERE conversation_id = $1 AND status IN ('ok', 'clarify')
       ORDER BY created_at DESC
       LIMIT 4`,
      [conversationId]
    );
    if (res.rows.length === 0) return undefined;
    const turns: ConversationTurn[] = res.rows
      .slice()
      .reverse()
      .map((r) => ({
        question: r.question,
        sql: r.sql_text || null,
        status: r.status,
        explanation: r.explanation || null,
      }));
    const lastOk = res.rows.find((r) => r.status === 'ok' && r.sql_text);
    const fallback = res.rows[0];
    return {
      question: lastOk?.question || fallback.question,
      sql: lastOk?.sql_text || '',
      turns,
    };
  } catch {
    // Non-fatal
  }
  return undefined;
}

export async function logQuery(params: {
  conversationId?: string;
  question: string;
  sqlText?: string;
  status: string;
  rowCount: number;
  costUsd: number;
  latencyMs: number;
  resultJson?: unknown;
}): Promise<number | null> {
  try {
    await ensureAppTables();
    const res = await appPool.query(
      `INSERT INTO app.query_log (conversation_id, question, sql_text, status, row_count, cost_usd, latency_ms, result_json)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id`,
      [
        params.conversationId ?? null,
        params.question,
        params.sqlText ?? null,
        params.status,
        params.rowCount,
        params.costUsd,
        params.latencyMs,
        params.resultJson ? JSON.stringify(params.resultJson) : null,
      ]
    );
    return Number(res.rows[0]?.id ?? null);
  } catch (err) {
    console.error('Failed to log query:', err);
    return null;
  }
}
