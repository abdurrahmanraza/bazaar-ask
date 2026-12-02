import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { readonlyPool } from './executor';
import { estimateCostUsd, sendLangfuseOtelTrace } from './llm';
import { generateGroundedNarrative } from './narrative';
import { extractNumbersFromText } from './numberChecker';
import { ChartDecision } from './chartChooser';

const MODEL_NAME = process.env.LLM_MODEL || 'gemini-3.5-flash-lite';

let aiClient: GoogleGenAI | null = null;
function getAi(): GoogleGenAI {
  if (aiClient) return aiClient;
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error('GEMINI_API_KEY is missing in .env');
  aiClient = new GoogleGenAI({ apiKey });
  return aiClient;
}

const WhyScopeSchema = z.object({
  status: z
    .enum(['ok', 'out_of_scope', 'unsafe'])
    .nullish()
    .transform((v) => v ?? 'ok'),
  reason: z.string().nullish(),
  metric: z
    .enum(['sales', 'returns', 'footfall'])
    .nullish()
    .transform((v) => v ?? 'sales'),
  scopeType: z
    .enum(['store', 'city', 'category', 'brand', 'overall'])
    .nullish()
    .transform((v) => v ?? 'overall'),
  scopeValue: z.string().nullish(),
  startDate: z
    .string()
    .nullish()
    .transform((v) => v ?? '2026-11-16'),
  endDate: z
    .string()
    .nullish()
    .transform((v) => v ?? '2026-11-22'),
  prevStartDate: z
    .string()
    .nullish()
    .transform((v) => v ?? '2026-11-09'),
  prevEndDate: z
    .string()
    .nullish()
    .transform((v) => v ?? '2026-11-15'),
});

export interface WhyEvidenceItem {
  source: 'store_events' | 'promotions' | 'returns' | 'stock_out' | 'footfall';
  summary: string;
  details: Record<string, unknown>;
}

export interface WhyAnalysisResult {
  status: 'ok' | 'out_of_scope' | 'unsafe';
  message?: string;
  sql?: string;
  definitionsUsed: string[];
  rows?: Record<string, unknown>[];
  columns?: string[];
  rowCount?: number;
  chart?: ChartDecision;
  explanation?: string | null;
  why?: {
    metric: string;
    period: string;
    previousPeriod: string;
    prevValue: number;
    curValue: number;
    pctChange: number;
    evidence: WhyEvidenceItem[];
    causeFound: boolean;
  };
  costUsd: number;
  latencyMs: number;
}

/**
 * Detect whether a plain-English question is a "why" / root-cause question.
 */
export function isWhyQuestion(question: string): boolean {
  return /\b(why|cause|reason|what happened|what drove|kyun)\b/i.test(question);
}

async function extractWhyScope(
  question: string,
  traceIdHex?: string
): Promise<{ scope: z.infer<typeof WhyScopeSchema>; costUsd: number }> {
  const ai = getAi();
  const systemInstruction = `You extract structured scope & date windows for retail root-cause ("why") questions.
Dataset covers 2025-06-01 to 2026-11-30. Today is 2026-12-01.
Known stores: BazaarPlus Baner (Pune), BazaarPlus Kothrud (Pune), BazaarPlus Viman Nagar (Pune), BazaarPlus Wakad (Pune), BazaarPlus Andheri (Mumbai), BazaarPlus Bandra (Mumbai), BazaarPlus Powai (Mumbai), BazaarPlus Thane (Mumbai), BazaarPlus Banjara Hills (Hyderabad), BazaarPlus Jubilee Hills (Hyderabad), BazaarPlus Gachibowli (Hyderabad), BazaarPlus Madhapur (Hyderabad).
Known cities: Pune, Mumbai, Hyderabad.
Known brands include FreshHarvest. Known categories include Snacks & Beverages, Staples & Grains, Dairy & Eggs, etc.

Return ONLY valid JSON:
{
  "status": "ok" | "out_of_scope" | "unsafe",
  "reason": "only when out_of_scope or unsafe",
  "metric": "sales" | "returns" | "footfall",
  "scopeType": "store" | "city" | "category" | "brand" | "overall",
  "scopeValue": "exact matching name or null (e.g. 'Baner', 'Hyderabad', 'Snacks & Beverages', 'FreshHarvest')",
  "startDate": "YYYY-MM-DD",
  "endDate": "YYYY-MM-DD",
  "prevStartDate": "YYYY-MM-DD",
  "prevEndDate": "YYYY-MM-DD"
}
Rules:
- If the question is in a language other than English (or asks for future forecasts/competitor prices), set status="out_of_scope".
- If the question asks to modify/delete data or access customer phone/email, set status="unsafe".
- If "last week" is mentioned, use 2026-11-23 to 2026-11-29 (and prev 2026-11-16 to 2026-11-22).
- Make prevStartDate..prevEndDate the equal-length period immediately before startDate.`;

  const startMs = Date.now();
  const res = await ai.models.generateContent({
    model: MODEL_NAME,
    contents: `Question: "${question}"`,
    config: {
      systemInstruction,
      temperature: 0,
      responseMimeType: 'application/json',
    },
  });
  const endMs = Date.now();

  const inTok = res.usageMetadata?.promptTokenCount ?? 0;
  const outTok = res.usageMetadata?.candidatesTokenCount ?? 0;
  const costUsd = estimateCostUsd(inTok, outTok);
  const raw = (res.text ?? '{}').trim();
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const parsed = WhyScopeSchema.parse(JSON.parse(fenced ? fenced[1] : raw));

  await sendLangfuseOtelTrace({
    traceIdHex,
    spanName: 'why-scope-extractor',
    model: MODEL_NAME,
    input: question,
    output: JSON.stringify(parsed),
    inputTokens: inTok,
    outputTokens: outTok,
    costUsd,
    startMs,
    endMs,
  });

  return { scope: parsed, costUsd };
}

/**
 * Code-driven "Why" analyser:
 * 1. Extracts target scope & date window.
 * 2. Computes period-over-period change + breakdown rows from PostgreSQL.
 * 3. Runs 4 evidence SQL queries (store_events, promotions, returns.reason, footfall/stock-out).
 * 4. Calls narrative writer strictly with verified numbers & evidence.
 */
export async function analyzeWhyQuestion(
  question: string,
  traceIdHex?: string
): Promise<WhyAnalysisResult> {
  const totalStart = Date.now();
  let totalCost = 0;

  const { scope, costUsd: scopeCost } = await extractWhyScope(question, traceIdHex);
  totalCost += scopeCost;

  if (scope.status !== 'ok') {
    return {
      status: scope.status,
      definitionsUsed: [],
      message: scope.reason || "This data can't answer that question.",
      costUsd: Number(totalCost.toFixed(6)),
      latencyMs: Date.now() - totalStart,
    };
  }

  const { metric, scopeType, scopeValue, startDate, endDate, prevStartDate, prevEndDate } = scope;
  const endExclusive = addDays(endDate, 1);
  const prevEndExclusive = addDays(prevEndDate, 1);

  // Resolve store IDs if scoped to store or city
  let storeIds: number[] | null = null;
  if (scopeType === 'store' && scopeValue) {
    const sr = await readonlyPool.query(
      `SELECT id, name FROM stores WHERE name ILIKE $1 LIMIT 5`,
      [`%${scopeValue}%`]
    );
    storeIds = sr.rows.map((r) => Number(r.id));
  } else if (scopeType === 'city' && scopeValue) {
    const sr = await readonlyPool.query(
      `SELECT id FROM stores WHERE city ILIKE $1`,
      [`%${scopeValue}%`]
    );
    storeIds = sr.rows.map((r) => Number(r.id));
  }

  // Step 2: Period-over-period comparison + breakdown rows
  let prevValue = 0;
  let curValue = 0;
  let breakdownRows: Record<string, unknown>[] = [];
  let breakdownSql = '';
  let breakdownParams: unknown[] = [];

  if (metric === 'returns') {
    const brandFilter = scopeType === 'brand' && scopeValue ? `AND p.brand ILIKE $5` : '';
    const params: unknown[] = [prevStartDate, prevEndExclusive, startDate, endExclusive];
    if (brandFilter) params.push(`%${scopeValue}%`);
    breakdownParams = params;

    breakdownSql = `
      SELECT r.reason,
        SUM(CASE WHEN r.returned_at >= $1 AND r.returned_at < $2 THEN r.qty ELSE 0 END)::int AS previous_returns,
        SUM(CASE WHEN r.returned_at >= $3 AND r.returned_at < $4 THEN r.qty ELSE 0 END)::int AS current_returns
      FROM returns r
      JOIN products p ON p.id = r.product_id
      WHERE r.returned_at >= $1 AND r.returned_at < $4 ${brandFilter}
      GROUP BY r.reason
      ORDER BY current_returns DESC
      LIMIT 10
    `.trim();
    const res = await readonlyPool.query(breakdownSql, params);
    breakdownRows = res.rows;
    for (const r of res.rows) {
      prevValue += Number(r.previous_returns || 0);
      curValue += Number(r.current_returns || 0);
    }
  } else if (scopeType === 'category' && scopeValue) {
    breakdownSql = `
      SELECT p.category,
        ROUND(SUM(CASE WHEN s.sold_at >= $1 AND s.sold_at < $2 THEN si.qty * si.unit_price ELSE 0 END), 2) AS previous_sales,
        ROUND(SUM(CASE WHEN s.sold_at >= $3 AND s.sold_at < $4 THEN si.qty * si.unit_price ELSE 0 END), 2) AS current_sales
      FROM sale_items si
      JOIN sales s ON s.id = si.sale_id
      JOIN products p ON p.id = si.product_id
      WHERE s.sold_at >= $1 AND s.sold_at < $4 AND p.category ILIKE $5
      GROUP BY p.category
    `.trim();
    const catParams = [
      prevStartDate,
      prevEndExclusive,
      startDate,
      endExclusive,
      `%${scopeValue}%`,
    ];
    breakdownParams = catParams;
    const res = await readonlyPool.query(breakdownSql, catParams);
    breakdownRows = res.rows;
    prevValue = Number(res.rows[0]?.previous_sales || 0);
    curValue = Number(res.rows[0]?.current_sales || 0);
  } else {
    const storeFilter = storeIds && storeIds.length > 0 ? `AND st.id = ANY($5)` : '';
    const params: unknown[] = [prevStartDate, prevEndExclusive, startDate, endExclusive];
    if (storeFilter) params.push(storeIds);
    breakdownParams = params;

    breakdownSql = `
      SELECT st.name AS store_name,
        ROUND(SUM(CASE WHEN s.sold_at >= $1 AND s.sold_at < $2 THEN s.total ELSE 0 END), 2) AS previous_sales,
        ROUND(SUM(CASE WHEN s.sold_at >= $3 AND s.sold_at < $4 THEN s.total ELSE 0 END), 2) AS current_sales
      FROM sales s
      JOIN stores st ON st.id = s.store_id
      WHERE s.sold_at >= $1 AND s.sold_at < $4 ${storeFilter}
      GROUP BY st.name
      ORDER BY (SUM(CASE WHEN s.sold_at >= $3 AND s.sold_at < $4 THEN s.total ELSE 0 END) - SUM(CASE WHEN s.sold_at >= $1 AND s.sold_at < $2 THEN s.total ELSE 0 END)) ASC
      LIMIT 12
    `.trim();
    const res = await readonlyPool.query(breakdownSql, params);
    breakdownRows = res.rows;
    for (const r of res.rows) {
      prevValue += Number(r.previous_sales || 0);
      curValue += Number(r.current_sales || 0);
    }
  }

  const pctChange =
    prevValue > 0
      ? Number((((curValue - prevValue) / prevValue) * 100).toFixed(1))
      : 0;

  // Step 3: 4 Evidence Detective Queries
  const evidence: WhyEvidenceItem[] = [];
  const extraNumbers: number[] = [prevValue, curValue, pctChange];

  // 3a. store_events check (relevant for overall, store, or city sales/footfall)
  if (metric !== 'returns') {
    const evStoreFilter = storeIds && storeIds.length > 0 ? `AND se.store_id = ANY($3)` : '';
    const evParams: unknown[] = [startDate, endDate];
    if (evStoreFilter) evParams.push(storeIds);
    const evRes = await readonlyPool.query(
      `SELECT st.name AS store_name, se.type, se.note, COUNT(*)::int AS days_affected,
              MIN(se.date)::text AS first_date, MAX(se.date)::text AS last_date
       FROM store_events se
       JOIN stores st ON st.id = se.store_id
       WHERE se.date >= $1 AND se.date <= $2 ${evStoreFilter}
       GROUP BY st.name, se.type, se.note
       ORDER BY days_affected DESC`,
      evParams
    );
    for (const row of evRes.rows) {
      extraNumbers.push(Number(row.days_affected));
      evidence.push({
        source: 'store_events',
        summary: `${row.store_name}: ${row.type} for ${row.days_affected} day(s) (${row.first_date} to ${row.last_date}) — "${row.note}"`,
        details: row,
      });
    }
  }

  // 3b. promotions check (relevant for category or overall sales, not returns)
  if (metric !== 'returns' && (scopeType === 'category' || scopeType === 'overall')) {
    const promoCatFilter = scopeType === 'category' && scopeValue ? `AND category ILIKE $3` : '';
    const promoParams: unknown[] = [endDate, startDate];
    if (promoCatFilter) promoParams.push(`%${scopeValue}%`);
    const promoRes = await readonlyPool.query(
      `SELECT name, category, discount_pct, start_date::text, end_date::text
       FROM promotions
       WHERE start_date <= $1 AND end_date >= $2 ${promoCatFilter}
       ORDER BY discount_pct DESC
       LIMIT 5`,
      promoParams
    );
    for (const row of promoRes.rows) {
      extraNumbers.push(Number(row.discount_pct));
      evidence.push({
        source: 'promotions',
        summary: `Promotion "${row.name}" on ${row.category} (${row.discount_pct}% discount, ${row.start_date} to ${row.end_date})`,
        details: row,
      });
    }
  }

  // 3c. returns reason check (if returns spiked or brand scoped)
  if (metric === 'returns' || scopeType === 'brand') {
    for (const row of breakdownRows.slice(0, 3)) {
      const prevR = Number(row.previous_returns || 0);
      const curR = Number(row.current_returns || 0);
      if (curR > prevR * 1.5 && curR >= 10) {
        extraNumbers.push(prevR, curR);
        evidence.push({
          source: 'returns',
          summary: `Return reason "${row.reason}" jumped from ${prevR} to ${curR} items`,
          details: row,
        });
      }
    }
  }

  // 3d. footfall vs sales + top product stock-out check (when store scoped)
  if (storeIds && storeIds.length === 1) {
    const sid = storeIds[0];
    const ffRes = await readonlyPool.query(
      `SELECT
        SUM(CASE WHEN date >= $1 AND date <= $2 THEN visitors ELSE 0 END)::int AS prev_visitors,
        SUM(CASE WHEN date >= $3 AND date <= $4 THEN visitors ELSE 0 END)::int AS cur_visitors
       FROM footfall WHERE store_id = $5`,
      [prevStartDate, prevEndDate, startDate, endDate, sid]
    );
    const prevV = Number(ffRes.rows[0]?.prev_visitors || 0);
    const curV = Number(ffRes.rows[0]?.cur_visitors || 0);
    if (prevV > 0) {
      const ffPct = Number((((curV - prevV) / prevV) * 100).toFixed(1));
      extraNumbers.push(prevV, curV, ffPct);
      if (ffPct >= 15) {
        evidence.push({
          source: 'footfall',
          summary: `Store footfall rose ${ffPct}% (${prevV} to ${curV} visitors) while sales changed ${pctChange}%`,
          details: { prev_visitors: prevV, cur_visitors: curV, footfall_pct_change: ffPct },
        });
      }
    }

    // Top products in prior 60 days that had ZERO sales in [startDate, endExclusive)
    const lookbackStart = addDays(startDate, -60);
    const stockRes = await readonlyPool.query(
      `WITH prior_top AS (
         SELECT p.id, p.name, SUM(si.qty)::int AS prior_qty
         FROM sale_items si
         JOIN sales s ON s.id = si.sale_id
         JOIN products p ON p.id = si.product_id
         WHERE s.store_id = $1 AND s.sold_at >= $2 AND s.sold_at < $3
         GROUP BY p.id, p.name
         ORDER BY prior_qty DESC
         LIMIT 3
       ),
       cur_sales AS (
         SELECT si.product_id, SUM(si.qty)::int AS cur_qty
         FROM sale_items si
         JOIN sales s ON s.id = si.sale_id
         WHERE s.store_id = $1 AND s.sold_at >= $3 AND s.sold_at < $4
         GROUP BY si.product_id
       )
       SELECT pt.id AS product_id, pt.name AS product_name, pt.prior_qty, COALESCE(cs.cur_qty, 0)::int AS cur_qty
       FROM prior_top pt
       LEFT JOIN cur_sales cs ON cs.product_id = pt.id
       WHERE COALESCE(cs.cur_qty, 0) = 0`,
      [sid, lookbackStart, startDate, endExclusive]
    );
    for (const row of stockRes.rows) {
      extraNumbers.push(Number(row.prior_qty), 0);
      evidence.push({
        source: 'stock_out',
        summary: `Top product "${row.product_name}" (sold ${row.prior_qty} units in prior 60 days) had 0 sales during this period (likely out of stock)`,
        details: row,
      });
    }
  }

  const evidenceText =
    evidence.length > 0
      ? evidence.map((e) => `- [${e.source}] ${e.summary}`).join('\n')
      : 'No clear cause was found in store_events, promotions, returns, or stock-outs.';

  const extraContextNote = `Period ${startDate} to ${endDate} vs ${prevStartDate} to ${prevEndDate}: changed from ${prevValue} to ${curValue} (${pctChange}%).\nVerified Evidence:\n${evidenceText}`;
  for (const item of extractNumbersFromText(extraContextNote)) {
    extraNumbers.push(Math.abs(item.value), item.value);
  }
  extraNumbers.push(evidence.length);

  const narrative = await generateGroundedNarrative({
    question,
    rows: breakdownRows,
    extraFactsNumbers: extraNumbers,
    extraContextNote,
    traceIdHex,
  });
  totalCost += narrative.costUsd;

  const columns = breakdownRows[0] ? Object.keys(breakdownRows[0]) : [];

  return {
    status: 'ok',
    sql: inlineSqlParams(breakdownSql, breakdownParams),
    definitionsUsed: ['Net sales', 'Return rate', 'Store events & promotions evidence'],
    rows: breakdownRows,
    columns,
    rowCount: breakdownRows.length,
    chart: {
      chartType: 'bar',
      xKey: columns[0],
      yKeys: columns.length >= 3 ? [columns[2]] : columns.slice(1, 2),
    },
    explanation: narrative.explanation,
    why: {
      metric,
      period: `${startDate} to ${endDate}`,
      previousPeriod: `${prevStartDate} to ${prevEndDate}`,
      prevValue,
      curValue,
      pctChange,
      evidence,
      causeFound: evidence.length > 0,
    },
    costUsd: Number(totalCost.toFixed(6)),
    latencyMs: Date.now() - totalStart,
  };
}

function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function inlineSqlParams(sql: string, params: unknown[]): string {
  let out = sql;
  params.forEach((val, idx) => {
    const placeholder = `$${idx + 1}`;
    if (Array.isArray(val)) {
      const nums = val.map((v) => Number(v)).filter(Number.isFinite);
      const inList = nums.length > 0 ? nums.join(', ') : 'NULL';
      out = out.replace(new RegExp(`=\\s*ANY\\(\\${placeholder}\\)`, 'g'), `IN (${inList})`);
      out = out.replace(new RegExp(`\\${placeholder}\\b`, 'g'), `ARRAY[${inList}]`);
    } else if (typeof val === 'number' && Number.isFinite(val)) {
      out = out.replace(new RegExp(`\\${placeholder}\\b`, 'g'), String(val));
    } else {
      const escaped = String(val ?? '').replace(/'/g, "''");
      out = out.replace(new RegExp(`\\${placeholder}\\b`, 'g'), `'${escaped}'`);
    }
  });
  return out;
}
