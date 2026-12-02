import { GoogleGenAI } from '@google/genai';
import {
  buildResultFacts,
  formatInrIndian,
  verifyNarrativeNumbers,
} from './numberChecker';
import { estimateCostUsd, sendLangfuseOtelTrace } from './llm';

const MODEL_NAME = process.env.LLM_MODEL || 'gemini-3.5-flash-lite';
const NARRATIVE_FALLBACKS = [
  MODEL_NAME,
  'gemini-3.1-flash-lite',
  'gemini-2.5-flash-lite',
].filter((v, i, a) => a.indexOf(v) === i);

let aiClient: GoogleGenAI | null = null;
function getAi(): GoogleGenAI {
  if (aiClient) return aiClient;
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error('GEMINI_API_KEY is missing in .env');
  aiClient = new GoogleGenAI({ apiKey });
  return aiClient;
}

export interface NarrativeResult {
  explanation: string | null;
  costUsd: number;
  grounded: boolean;
}

/**
 * Generate a 2-4 sentence explanation strictly from code-derived facts.
 * Runs verifyNarrativeNumbers(); if any number is ungrounded, rewrites once;
 * if still ungrounded, returns explanation: null (Red Line #1).
 */
export async function generateGroundedNarrative(params: {
  question: string;
  rows: Record<string, unknown>[];
  extraFactsNumbers?: number[];
  extraContextNote?: string;
  traceIdHex?: string;
}): Promise<NarrativeResult> {
  if (!params.rows.length) {
    return {
      explanation: 'No matching records were found for this question in the dataset.',
      costUsd: 0,
      grounded: true,
    };
  }

  const facts = buildResultFacts(
    params.rows,
    params.question,
    params.extraFactsNumbers
  );

  // Pre-format large currency-looking totals so the AI writes clean lakh/crore numbers
  const formattedTotals = Object.fromEntries(
    Object.entries(facts.columnTotals).map(([k, v]) => [
      k,
      Math.abs(v) >= 1000 && /sales|total|rev|amount|spend|cost|value/i.test(k)
        ? `${v} (${formatInrIndian(v)})`
        : v,
    ])
  );

  const factsJson = JSON.stringify(
    {
      rowCount: facts.rowCount,
      columnTotals: formattedTotals,
      rowsPreview: facts.rowsPreview.slice(0, 10),
      extraContext: params.extraContextNote,
    },
    null,
    2
  );

  const systemInstruction = `You are BazaarAsk's retail analyst narrator.
Write 2 to 3 crisp, easy-to-read sentences explaining the answer to a busy store manager.
STRICT RULES:
1. Use ONLY numbers that appear in the provided FACTS JSON (or the user's question). NEVER invent, estimate, or extrapolate any number.
2. Express Indian Rupee amounts cleanly in lakh or crore (e.g. ₹52.62 lakh, ₹1.20 crore). NEVER repeat the raw unformatted number in parentheses like "₹1.67 lakh (166740.70)" — pick ONE clean format per number.
3. Return plain text only (no markdown headings or bullet lists).`;

  const ai = getAi();
  let totalCost = 0;

  const callNarrator = async (prompt: string, spanName: string) => {
    const startMs = Date.now();
    let res: Awaited<ReturnType<typeof ai.models.generateContent>> | null = null;
    let usedModel = MODEL_NAME;
    let lastErr: unknown;

    for (const model of NARRATIVE_FALLBACKS) {
      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          res = await ai.models.generateContent({
            model,
            contents: prompt,
            config: { systemInstruction, temperature: 0 },
          });
          usedModel = model;
          break;
        } catch (err) {
          lastErr = err;
          const msg = err instanceof Error ? err.message : String(err);
          if (!(msg.includes('429') || msg.includes('503') || msg.includes('UNAVAILABLE'))) {
            throw err;
          }
          if (attempt === 1) await new Promise((r) => setTimeout(r, 1500));
        }
      }
      if (res) break;
    }
    if (!res) throw lastErr;

    const endMs = Date.now();
    const inTok = res.usageMetadata?.promptTokenCount ?? 0;
    const outTok = res.usageMetadata?.candidatesTokenCount ?? 0;
    const cost = estimateCostUsd(inTok, outTok);
    totalCost += cost;

    const text = (res.text ?? '').trim();
    await sendLangfuseOtelTrace({
      traceIdHex: params.traceIdHex,
      spanName,
      model: usedModel,
      input: prompt,
      output: text,
      inputTokens: inTok,
      outputTokens: outTok,
      costUsd: cost,
      startMs,
      endMs,
    });
    return text;
  };

  const basePrompt = `Question: "${params.question}"\n\nFACTS:\n${factsJson}`;
  let text = await callNarrator(basePrompt, 'gemini-narrative-writer');
  let check = verifyNarrativeNumbers(text, facts.allowedNumbers);

  if (!check.ok) {
    const badList = check.ungrounded.map((u) => u.raw).join(', ');
    console.warn(`[numberChecker] Rewrite triggered. Ungrounded: [${badList}] in: "${text}"`);
    const retryPrompt = `${basePrompt}\n\nYour previous explanation contained ungrounded numbers not present in FACTS: [${badList}].\nRewrite in 2-4 sentences using ONLY exact numbers from FACTS.`;
    text = await callNarrator(retryPrompt, 'gemini-narrative-rewrite');
    check = verifyNarrativeNumbers(text, facts.allowedNumbers);
  }

  if (!check.ok) {
    console.warn(`[numberChecker] Dropped narrative after rewrite. Ungrounded:`, check.ungrounded);
    return {
      explanation: null,
      costUsd: Number(totalCost.toFixed(6)),
      grounded: false,
    };
  }

  return {
    explanation: text,
    costUsd: Number(totalCost.toFixed(6)),
    grounded: true,
  };
}
