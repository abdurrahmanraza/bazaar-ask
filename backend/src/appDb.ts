import path from 'path';
import dotenv from 'dotenv';
import { Pool } from 'pg';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const appConnectionString =
  process.env.APP_DATABASE_URL ||
  'postgresql://bazaar_app:bazaar_app_pass@localhost:5432/bazaar_ask';

/**
 * Dedicated pool for app.* metadata tables (query_log, feedback, pins).
 */
export const appPool = new Pool({
  connectionString: appConnectionString,
});

export async function logQuery(params: {
  conversationId?: string;
  question: string;
  sqlText?: string;
  status: string;
  rowCount: number;
  costUsd: number;
  latencyMs: number;
}): Promise<number | null> {
  try {
    const res = await appPool.query(
      `INSERT INTO app.query_log (conversation_id, question, sql_text, status, row_count, cost_usd, latency_ms)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id`,
      [
        params.conversationId ?? null,
        params.question,
        params.sqlText ?? null,
        params.status,
        params.rowCount,
        params.costUsd,
        params.latencyMs,
      ]
    );
    return Number(res.rows[0]?.id ?? null);
  } catch (err) {
    console.error('Failed to log query:', err);
    return null;
  }
}
