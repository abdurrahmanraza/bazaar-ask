import express from 'express';
import cors from 'cors';
import cron from 'node-cron';
import { z } from 'zod';
import { checkDbHealth } from './db';
import { runAskPipeline } from './pipeline';
import {
  appPool,
  ensureAppTables,
  getLastConversationContext,
  logQuery,
  upsertConversation,
} from './appDb';
import { checkSql } from './sqlChecker';
import { executeReadonlySql } from './executor';
import { loadSemanticLayer } from './semantic';
import { chooseChart } from './chartChooser';
import { buildWeeklyInsight, sendWeeklyTestEmail } from './emailService';
import { analyzeWhyQuestion } from './whyAnalyser';

const app = express();
const port = Number(process.env.PORT) || 4000;
const corsOrigin = process.env.CORS_ORIGIN || 'http://localhost:3000';

app.use(cors({ origin: corsOrigin }));
app.use(express.json());

// In-memory conversation context for follow-ups (expanded in Level 5)
const conversationContext = new Map<string, { question: string; sql: string }>();

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'bazaarask-backend' });
});

app.get('/api/health/db', async (_req, res) => {
  try {
    const ok = await checkDbHealth();
    res.json({ ok, database: 'bazaar_ask' });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Database connection failed';
    res.status(500).json({ ok: false, error: message });
  }
});

const AskBodySchema = z.object({
  question: z.string().min(1).max(500),
  conversationId: z.string().optional(),
});

app.post('/api/ask', async (req, res) => {
  const parsed = AskBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid question payload' });
    return;
  }

  const { question, conversationId } = parsed.data;
  let prev = conversationId ? conversationContext.get(conversationId) : undefined;
  if (!prev && conversationId) {
    prev = await getLastConversationContext(conversationId);
  }

  try {
    if (conversationId) {
      await upsertConversation(conversationId, question).catch(() => {});
    }

    const result = await runAskPipeline(question, prev);

    if (conversationId && result.status === 'ok' && result.sql) {
      conversationContext.set(conversationId, { question, sql: result.sql });
    }

    const queryLogId = await logQuery({
      conversationId,
      question,
      sqlText: result.sql,
      status: result.status,
      rowCount: result.rowCount ?? 0,
      costUsd: result.costUsd,
      latencyMs: result.latencyMs,
      resultJson: result,
    });

    res.json({ queryLogId, ...result });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to process question';
    res.status(500).json({ status: 'error', message });
  }
});

app.get('/api/conversations', async (_req, res) => {
  try {
    await ensureAppTables();
    const result = await appPool.query(
      `SELECT c.id, c.title, c.updated_at,
              COUNT(q.id)::int AS message_count
       FROM app.conversations c
       LEFT JOIN app.query_log q ON q.conversation_id = c.id
       GROUP BY c.id, c.title, c.updated_at
       ORDER BY c.updated_at DESC
       LIMIT 30`
    );
    res.json({ conversations: result.rows });
  } catch {
    res.json({ conversations: [] });
  }
});

app.get('/api/conversations/:id', async (req, res) => {
  try {
    await ensureAppTables();
    const result = await appPool.query(
      `SELECT id, question, status, result_json, created_at
       FROM app.query_log
       WHERE conversation_id = $1
       ORDER BY created_at ASC`,
      [req.params.id]
    );
    res.json({ messages: result.rows });
  } catch {
    res.json({ messages: [] });
  }
});

app.delete('/api/conversations/:id', async (req, res) => {
  try {
    await ensureAppTables();
    await appPool.query(
      `DELETE FROM app.feedback WHERE query_log_id IN (SELECT id FROM app.query_log WHERE conversation_id = $1)`,
      [req.params.id]
    );
    await appPool.query(`DELETE FROM app.query_log WHERE conversation_id = $1`, [req.params.id]);
    await appPool.query(`DELETE FROM app.conversations WHERE id = $1`, [req.params.id]);
    conversationContext.delete(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to delete conversation';
    res.status(500).json({ error: message });
  }
});

const FeedbackBodySchema = z.object({
  queryLogId: z.number().int().positive(),
  rating: z.enum(['up', 'down']),
  comment: z.string().max(500).optional(),
});

app.post('/api/feedback', async (req, res) => {
  const parsed = FeedbackBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid feedback payload' });
    return;
  }
  try {
    await appPool.query(
      `INSERT INTO app.feedback (query_log_id, rating, comment) VALUES ($1, $2, $3)`,
      [parsed.data.queryLogId, parsed.data.rating, parsed.data.comment ?? null]
    );
    res.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to save feedback';
    res.status(500).json({ error: message });
  }
});

const PinBodySchema = z.object({
  title: z.string().min(1).max(200),
  question: z.string().min(1).max(500),
  sql: z.string().min(1),
  chartType: z.enum(['number', 'line', 'bar', 'table']),
  result: z.unknown(),
});

app.get('/api/pins', async (_req, res) => {
  try {
    const result = await appPool.query(
      `SELECT id, title, question, sql_text, chart_type, last_result, last_refreshed_at, created_at
       FROM app.pins ORDER BY created_at DESC`
    );
    res.json({ pins: result.rows });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to load pins';
    res.status(500).json({ error: message });
  }
});

app.post('/api/pins', async (req, res) => {
  const parsed = PinBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid pin payload' });
    return;
  }
  const check = checkSql(parsed.data.sql);
  if (!check.ok || !check.safeSql) {
    res.status(400).json({ error: check.reason || 'Unsafe SQL cannot be pinned' });
    return;
  }
  try {
    const existing = await appPool.query(
      `SELECT id FROM app.pins WHERE LOWER(question) = LOWER($1) LIMIT 1`,
      [parsed.data.question]
    );
    if (existing.rows[0]?.id) {
      const updated = await appPool.query(
        `UPDATE app.pins
         SET sql_text = $1, chart_type = $2, last_result = $3, last_refreshed_at = NOW()
         WHERE id = $4
         RETURNING id, title, question, sql_text, chart_type, last_result, last_refreshed_at`,
        [
          check.safeSql,
          parsed.data.chartType,
          JSON.stringify(parsed.data.result),
          existing.rows[0].id,
        ]
      );
      res.json({ pin: updated.rows[0], deduplicated: true });
      return;
    }

    const result = await appPool.query(
      `INSERT INTO app.pins (title, question, sql_text, chart_type, last_result)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, title, question, sql_text, chart_type, last_result, last_refreshed_at`,
      [
        parsed.data.title,
        parsed.data.question,
        check.safeSql,
        parsed.data.chartType,
        JSON.stringify(parsed.data.result),
      ]
    );
    res.json({ pin: result.rows[0] });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to save pin';
    res.status(500).json({ error: message });
  }
});

app.patch('/api/pins/:id', async (req, res) => {
  const id = Number(req.params.id);
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  if (!Number.isFinite(id) || !title || title.length > 120) {
    res.status(400).json({ error: 'Valid pin id and title (1-120 chars) required' });
    return;
  }
  try {
    const result = await appPool.query(
      `UPDATE app.pins SET title = $1 WHERE id = $2
       RETURNING id, title, question, sql_text, chart_type, last_result, last_refreshed_at, created_at`,
      [title, id]
    );
    if (result.rows.length === 0) {
      res.status(404).json({ error: 'Pin not found' });
      return;
    }
    res.json({ pin: result.rows[0] });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to rename pin';
    res.status(500).json({ error: message });
  }
});

app.delete('/api/pins/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid pin id' });
    return;
  }
  try {
    await appPool.query(`DELETE FROM app.pins WHERE id = $1`, [id]);
    res.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to delete pin';
    res.status(500).json({ error: message });
  }
});

async function refreshAllPins(): Promise<number> {
  const pinsRes = await appPool.query(`SELECT id, question, sql_text, last_result FROM app.pins`);
  let refreshed = 0;
  for (const pin of pinsRes.rows) {
    try {
      const isRelativeWhy =
        Boolean(pin.last_result?.whySummary) &&
        /\b(last|this|yesterday|today|recent|past)\b/i.test(String(pin.question || ''));

      if (isRelativeWhy) {
        const whyRes = await analyzeWhyQuestion(String(pin.question));
        if (whyRes.status === 'ok' && whyRes.sql && whyRes.rows && whyRes.columns && whyRes.chart) {
          await appPool.query(
            `UPDATE app.pins SET sql_text = $1, last_result = $2, chart_type = $3, last_refreshed_at = NOW() WHERE id = $4`,
            [
              whyRes.sql,
              JSON.stringify({
                columns: whyRes.columns,
                rows: whyRes.rows.slice(0, 50),
                chart: whyRes.chart,
                ...(whyRes.explanation ? { explanation: whyRes.explanation } : {}),
                ...(whyRes.why
                  ? {
                      whySummary: {
                        pctChange: whyRes.why.pctChange,
                        period: whyRes.why.period,
                        previousPeriod: whyRes.why.previousPeriod,
                        evidence: whyRes.why.evidence.slice(0, 2),
                      },
                    }
                  : {}),
              }),
              whyRes.chart.chartType,
              pin.id,
            ]
          );
          refreshed++;
          continue;
        }
      }

      const check = checkSql(pin.sql_text);
      if (!check.ok || !check.safeSql) continue;
      const exec = await executeReadonlySql(check.safeSql);
      const chart = chooseChart(exec.columns, exec.rows);
      const prevExplanation =
        pin.last_result && typeof pin.last_result.explanation === 'string'
          ? pin.last_result.explanation
          : undefined;
      const prevWhySummary =
        pin.last_result && pin.last_result.whySummary
          ? pin.last_result.whySummary
          : undefined;
      await appPool.query(
        `UPDATE app.pins SET last_result = $1, chart_type = $2, last_refreshed_at = NOW() WHERE id = $3`,
        [
          JSON.stringify({
            columns: exec.columns,
            rows: exec.rows.slice(0, 50),
            chart,
            ...(prevExplanation ? { explanation: prevExplanation } : {}),
            ...(prevWhySummary ? { whySummary: prevWhySummary } : {}),
          }),
          chart.chartType,
          pin.id,
        ]
      );
      refreshed++;
    } catch {
      // Skip failed pin refresh without crashing others
    }
  }
  return refreshed;
}

app.post('/api/pins/refresh', async (_req, res) => {
  try {
    const refreshed = await refreshAllPins();
    const pinsRes = await appPool.query(
      `SELECT id, title, question, sql_text, chart_type, last_result, last_refreshed_at, created_at
       FROM app.pins ORDER BY created_at DESC`
    );
    res.json({ refreshed, pins: pinsRes.rows });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to refresh pins';
    res.status(500).json({ error: message });
  }
});

// Daily automatic pin refresh at 06:00 AM
cron.schedule('0 6 * * *', () => {
  refreshAllPins().catch((e) => console.error('Daily pin refresh failed:', e));
});

// Weekly Monday insight email at 08:00 AM (test mode only)
cron.schedule('0 8 * * 1', () => {
  sendWeeklyTestEmail().catch((e) => console.error('Weekly email cron failed:', e));
});

app.get('/api/email/preview', async (_req, res) => {
  try {
    const preview = await buildWeeklyInsight();
    res.json(preview);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to build email preview';
    res.status(500).json({ error: message });
  }
});

app.post('/api/email/send-test', async (req, res) => {
  try {
    const to = typeof req.body?.to === 'string' && req.body.to.trim() ? req.body.to.trim() : undefined;
    const result = await sendWeeklyTestEmail(to);
    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to send test email';
    res.status(500).json({ error: message });
  }
});

app.post('/api/export-csv', async (req, res) => {
  const sql = typeof req.body?.sql === 'string' ? req.body.sql : '';
  const check = checkSql(sql);
  if (!check.ok || !check.safeSql) {
    res.status(400).json({ error: check.reason || 'Unsafe SQL' });
    return;
  }
  try {
    const exec = await executeReadonlySql(check.safeSql);
    const safeCols = exec.columns.filter(
      (c) => c.toLowerCase() !== 'phone' && c.toLowerCase() !== 'email'
    );
    const escapeCsv = (val: unknown) => {
      const str = val === null || val === undefined ? '' : String(val);
      return str.includes(',') || str.includes('"') || str.includes('\n')
        ? `"${str.replace(/"/g, '""')}"`
        : str;
    };
    const header = safeCols.map(escapeCsv).join(',');
    const lines = exec.rows.map((r) => safeCols.map((c) => escapeCsv(r[c])).join(','));
    const csv = [header, ...lines].join('\n');

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="bazaarask-export.csv"');
    res.send(csv);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'CSV export failed';
    res.status(500).json({ error: message });
  }
});

app.get('/api/recent', async (_req, res) => {
  try {
    const result = await appPool.query(
      `SELECT DISTINCT ON (question) id, question, status, created_at
       FROM app.query_log
       WHERE status = 'ok'
       ORDER BY question, created_at DESC
       LIMIT 8`
    );
    res.json({ recent: result.rows });
  } catch {
    res.json({ recent: [] });
  }
});

app.get('/api/definitions', (_req, res) => {
  const semantic = loadSemanticLayer();
  res.json({
    company: semantic.company,
    currency: semantic.currency,
    currencyDisplay: semantic.currency_display,
    businessTerms: semantic.business_terms,
    metrics: Object.entries(semantic.metrics).map(([key, val]) => ({
      key,
      label: val.label,
      description: val.description,
    })),
    dimensions: semantic.dimensions,
  });
});

app.listen(port, () => {
  console.log(`BazaarAsk backend listening on http://localhost:${port}`);
});
