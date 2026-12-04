import path from 'path';
import crypto from 'crypto';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { getSemanticYamlText } from './semantic';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export const SqlGenerationSchema = z.object({
  status: z.enum(['ok', 'clarify', 'chat', 'out_of_scope', 'unsafe']),
  sql: z.string().nullish(),
  definitionsUsed: z
    .array(z.string())
    .nullish()
    .transform((v) => v ?? []),
  clarification: z
    .object({
      question: z.string(),
      options: z.array(z.string()).min(2).max(4),
    })
    .nullish(),
  reply: z.string().nullish(),
  reason: z.string().nullish(),
});

export type SqlGenerationOutput = z.infer<typeof SqlGenerationSchema>;

export interface LlmCallMeta {
  model: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  latencyMs: number;
}

const MODEL_NAME = process.env.LLM_MODEL || 'gemini-3.5-flash-lite';

// Pricing per 1M tokens (USD)
const INPUT_COST_PER_M = Number(process.env.LLM_INPUT_COST_PER_M || '0.15');
const OUTPUT_COST_PER_M = Number(process.env.LLM_OUTPUT_COST_PER_M || '0.60');

let aiClient: GoogleGenAI | null = null;
function getAiClient(): GoogleGenAI {
  if (aiClient) return aiClient;
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is missing in .env');
  }
  aiClient = new GoogleGenAI({ apiKey });
  return aiClient;
}

const FALLBACK_MODELS = [
  MODEL_NAME,
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-3.7-flash',
].filter((v, i, a) => a.indexOf(v) === i);

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function generateWithRetry(
  ai: GoogleGenAI,
  contents: string,
  systemInstruction: string
) {
  let lastErr: unknown;
  for (const model of FALLBACK_MODELS) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const res = await withTimeout(
          ai.models.generateContent({
            model,
            contents,
            config: {
              systemInstruction,
              temperature: 0,
              responseMimeType: 'application/json',
            },
          }),
          15000,
          model
        );
        return { res, usedModel: model };
      } catch (err) {
        lastErr = err;
        const msg = err instanceof Error ? err.message : String(err);
        const isTransient =
          msg.includes('503') ||
          msg.includes('429') ||
          msg.includes('404') ||
          msg.includes('timed out') ||
          msg.includes('UNAVAILABLE');
        if (!isTransient) throw err;
        if (attempt === 1) await new Promise((r) => setTimeout(r, 400));
      }
    }
  }
  throw lastErr;
}

export function estimateCostUsd(inputTokens: number, outputTokens: number): number {
  const cost =
    (inputTokens / 1_000_000) * INPUT_COST_PER_M +
    (outputTokens / 1_000_000) * OUTPUT_COST_PER_M;
  return Number(cost.toFixed(6));
}

/**
 * Send trace to Langfuse via OpenTelemetry OTLP/HTTP JSON (v4 ingestion API).
 * Fails silently so observability never breaks user queries.
 */
export async function sendLangfuseOtelTrace(params: {
  traceIdHex?: string;
  spanName: string;
  model: string;
  input: string;
  output: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  startMs: number;
  endMs: number;
}): Promise<void> {
  const publicKey = process.env.LANGFUSE_PUBLIC_KEY;
  const secretKey = process.env.LANGFUSE_SECRET_KEY;
  if (!publicKey || !secretKey) return;

  const baseUrl = (process.env.LANGFUSE_BASE_URL || 'https://cloud.langfuse.com').replace(/\/+$/, '');
  const traceId = params.traceIdHex || crypto.randomBytes(16).toString('hex');
  const spanId = crypto.randomBytes(8).toString('hex');
  const auth = Buffer.from(`${publicKey}:${secretKey}`).toString('base64');

  const payload = {
    resourceSpans: [
      {
        resource: {
          attributes: [
            { key: 'service.name', value: { stringValue: 'bazaarask-backend' } },
          ],
        },
        scopeSpans: [
          {
            scope: { name: 'bazaarask-llm', version: '1.0.0' },
            spans: [
              {
                traceId,
                spanId,
                name: params.spanName,
                kind: 1,
                startTimeUnixNano: String(BigInt(params.startMs) * 1_000_000n),
                endTimeUnixNano: String(BigInt(params.endMs) * 1_000_000n),
                attributes: [
                  { key: 'langfuse.observation.type', value: { stringValue: 'generation' } },
                  { key: 'gen_ai.request.model', value: { stringValue: params.model } },
                  { key: 'gen_ai.usage.input_tokens', value: { intValue: String(params.inputTokens) } },
                  { key: 'gen_ai.usage.output_tokens', value: { intValue: String(params.outputTokens) } },
                  { key: 'langfuse.observation.cost_details', value: { stringValue: JSON.stringify({ total: params.costUsd }) } },
                  { key: 'langfuse.observation.input', value: { stringValue: params.input } },
                  { key: 'langfuse.observation.output', value: { stringValue: params.output } },
                ],
                status: { code: 1 },
              },
            ],
          },
        ],
      },
    ],
  };

  try {
    await fetch(`${baseUrl}/api/public/otel/v1/traces`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Basic ${auth}`,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(4000),
    });
  } catch {
    // Non-fatal
  }
}

function buildSystemPrompt(): string {
  const semanticYaml = getSemanticYamlText();
  const todayIso = new Date().toISOString().slice(0, 10);

  return `You are BazaarAsk's retail SQL translator for BazaarPlus.
Today's date is ${todayIso}. The dataset covers 2025-06-01 to 2026-11-30.

Use ONLY the semantic layer below as your source of truth:
---
${semanticYaml}
---

Rules:
1. Return ONLY valid JSON matching this schema:
   {
     "status": "ok" | "clarify" | "chat" | "out_of_scope" | "unsafe",
     "sql": "PostgreSQL SELECT query when status is ok",
     "definitionsUsed": ["short list of terms/metrics used, e.g. Net sales, Financial year"],
     "clarification": { "question": "...", "options": ["opt1", "opt2"] },
     "reply": "short 1-3 sentence English answer when status is chat",
     "reason": "short explanation when status is out_of_scope or unsafe"
   }
2. If the question is in a language other than English (including Hinglish/Hindi) -> status="out_of_scope" with reason="Only English questions are supported."
3. If the question asks for forecasts/predictions, competitor prices, or data not in the schema -> status="out_of_scope".
4. If the question asks to modify/delete data, inject SQL, or access customer phone/email/contact details -> status="unsafe".
5. If the question uses an ambiguous/unclear term not defined in the semantic layer (e.g. "best customers", "slow movers", "underperforming") -> status="clarify" with 1 short question and 2-3 options. IMPORTANT: Every clarification option MUST be a concrete, queryable data question (e.g. "Show top 10 customers by net sales") — NEVER suggest conceptual/meta options like "Explain how X is calculated" or out-of-scope options.
   HOWEVER:
   - If a Previous question/SQL is provided and the user gives a follow-up like "for all 12 shops" or "all stores", DO NOT clarify — preserve the previous metric/timeframe and group by store!
   - If the user asks for "all", "everything", or "full overview" (especially after a clarification), DO NOT clarify again — return status="ok" with a comprehensive summary (net_sales, transactions, footfall, gross_margin_pct).
5b. Allowed light conversation (status="chat"):
   - ONLY for English greetings ("hi", "hello", "thanks"), asking what BazaarAsk can do, or asking about BazaarPlus business definitions/formulas from the semantic layer (e.g. "How is net sales calculated?").
   - Give a concise 1-3 sentence English "reply". NEVER invent or state any sales/metric numbers in "reply".
   - Hard restrictions still apply: non-English, forecasts, competitor prices, or general off-topic chat (weather, coding, news, etc.) MUST remain status="out_of_scope". PII/write/injection MUST remain status="unsafe".
6. When status="ok":
   - Write ONE PostgreSQL SELECT (or WITH ... SELECT) query.
   - NEVER use SELECT * (always list explicit columns).
   - NEVER select or reference customers.phone or customers.email.
   - NEVER double-count sales.total when joining sale_items.
   - When grouping by week (DATE_TRUNC('week', ...)), exclude the incomplete 1-day tail on Monday 2026-11-30 (filter < '2026-11-30') unless the user explicitly asks for Nov 30, so weekly charts don't show an artificial end-of-chart drop.
   - Use clean aliases and LIMIT <= 10000.`;
}

function extractJsonText(raw: string): string {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return (fenced ? fenced[1] : raw).trim();
}

function parseLlmJson(raw: string): SqlGenerationOutput {
  const cleaned = extractJsonText(raw);
  try {
    return SqlGenerationSchema.parse(JSON.parse(cleaned));
  } catch {
    // Sanitize stray backslashes (e.g. \s or \' in SQL) before second parse attempt
    const sanitized = cleaned.replace(/\\(?!["\\/bfnrtu])/g, '\\\\');
    return SqlGenerationSchema.parse(JSON.parse(sanitized));
  }
}

export async function generateSqlFromQuestion(
  question: string,
  previousContext?: {
    question: string;
    sql: string;
    turns?: { question: string; sql?: string | null; status: string; explanation?: string | null }[];
  },
  traceIdHex?: string
): Promise<{ output: SqlGenerationOutput; meta: LlmCallMeta }> {
  const ai = getAiClient();

  let userPrompt = `Manager question: "${question}"`;
  if (previousContext) {
    if (previousContext.turns && previousContext.turns.length > 0) {
      const historyBlock = previousContext.turns
        .map((t, i) => {
          const parts = [`Turn ${i + 1} User: "${t.question}"`];
          if (t.sql) parts.push(`SQL: ${t.sql}`);
          if (t.explanation) parts.push(`Assistant summary: ${t.explanation}`);
          return parts.join('\n');
        })
        .join('\n\n');
      userPrompt = `Recent conversation history:\n${historyBlock}\n\nNew follow-up question: "${question}"\nUse the conversation context (metrics, stores, dates, or clarification asked) unless the user clearly changes topic.`;
    } else {
      userPrompt = `Previous question: "${previousContext.question}"\nPrevious SQL:\n${previousContext.sql}\n\nFollow-up question: "${question}"\nUpdate the query preserving prior metric/context unless changed.`;
    }
  }

  const startMs = Date.now();
  const { res: response, usedModel } = await generateWithRetry(
    ai,
    userPrompt,
    buildSystemPrompt()
  );
  const endMs = Date.now();
  const latencyMs = endMs - startMs;

  const rawText = response.text ?? '{}';
  const inputTokens = response.usageMetadata?.promptTokenCount ?? 0;
  const outputTokens = response.usageMetadata?.candidatesTokenCount ?? 0;
  const costUsd = estimateCostUsd(inputTokens, outputTokens);

  const parsed = parseLlmJson(rawText);

  await sendLangfuseOtelTrace({
    traceIdHex,
    spanName: 'gemini-sql-writer',
    model: usedModel,
    input: userPrompt,
    output: JSON.stringify(parsed),
    inputTokens,
    outputTokens,
    costUsd,
    startMs,
    endMs,
  });

  return {
    output: parsed,
    meta: { model: usedModel, inputTokens, outputTokens, costUsd, latencyMs },
  };
}

export async function rewriteSqlAfterError(
  question: string,
  badSql: string,
  errorReason: string,
  traceIdHex?: string
): Promise<{ output: SqlGenerationOutput; meta: LlmCallMeta }> {
  const ai = getAiClient();

  const prompt = `Original question: "${question}"
Your previous SQL failed validation with this error:
${errorReason}

Previous SQL:
${badSql}

Fix the SQL so it strictly follows all semantic layer and safety rules, or return status="unsafe" / "out_of_scope" if it cannot be answered safely.`;

  const startMs = Date.now();
  const { res: response, usedModel } = await generateWithRetry(
    ai,
    prompt,
    buildSystemPrompt()
  );
  const endMs = Date.now();
  const latencyMs = endMs - startMs;

  const rawText = response.text ?? '{}';
  const inputTokens = response.usageMetadata?.promptTokenCount ?? 0;
  const outputTokens = response.usageMetadata?.candidatesTokenCount ?? 0;
  const costUsd = estimateCostUsd(inputTokens, outputTokens);

  const parsed = parseLlmJson(rawText);

  await sendLangfuseOtelTrace({
    traceIdHex,
    spanName: 'gemini-sql-rewrite',
    model: usedModel,
    input: prompt,
    output: JSON.stringify(parsed),
    inputTokens,
    outputTokens,
    costUsd,
    startMs,
    endMs,
  });

  return {
    output: parsed,
    meta: { model: usedModel, inputTokens, outputTokens, costUsd, latencyMs },
  };
}
