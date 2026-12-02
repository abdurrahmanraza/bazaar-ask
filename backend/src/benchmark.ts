import fs from 'fs';
import path from 'path';
import { runAskPipeline } from '../src/pipeline';
import { readonlyPool } from '../src/executor';
import { verifyNarrativeNumbers, buildResultFacts } from '../src/numberChecker';

interface BenchmarkQuestion {
  id: number;
  type: 'simple' | 'comparison' | 'why' | 'followup' | 'clarify' | 'out_of_scope' | 'unsafe';
  question: string;
  previousQuestion?: string;
  expectedChart?: string;
  expectedSql?: string;
  expectedCauseKeywords?: string[];
}

function normalizeCell(val: unknown): string | number {
  if (val instanceof Date) return val.toISOString().slice(0, 7); // YYYY-MM or YYYY-MM-DD
  if (typeof val === 'string') {
    if (/^\d{4}-\d{2}-\d{2}/.test(val)) return val.slice(0, 10);
    const n = Number(val);
    if (val.trim() !== '' && Number.isFinite(n)) return n;
    return val.trim().toLowerCase();
  }
  if (typeof val === 'number') return val;
  return String(val ?? '').trim().toLowerCase();
}

function valuesMatch(a: unknown, b: unknown): boolean {
  const na = normalizeCell(a);
  const nb = normalizeCell(b);
  if (typeof na === 'number' && typeof nb === 'number') {
    if (Math.abs(na - nb) <= 0.5) return true;
    const denom = Math.max(Math.abs(nb), 1);
    return Math.abs(na - nb) / denom <= 0.03; // 3% tolerance for rounding/timezone edge
  }
  if (typeof na === 'string' && typeof nb === 'string') {
    // Allow YYYY-MM match for truncated month timestamps
    if (/^\d{4}-\d{2}/.test(na) && /^\d{4}-\d{2}/.test(nb)) {
      return na.slice(0, 7) === nb.slice(0, 7);
    }
    return na === nb || na.includes(nb) || nb.includes(na);
  }
  return na === nb;
}

/**
 * Compare expected rows vs actual rows independent of column alias names.
 * For each expected row, checks that its non-empty values appear in a matching actual row.
 */
function rowsMatch(
  expectedRows: Record<string, unknown>[],
  actualRows: Record<string, unknown>[]
): boolean {
  if (expectedRows.length === 0) return actualRows.length === 0;
  if (actualRows.length === 0) return false;

  // Single scalar row
  if (expectedRows.length === 1 && actualRows.length === 1) {
    const expVals = Object.values(expectedRows[0]);
    const actVals = Object.values(actualRows[0]);
    return expVals.every((ev) => actVals.some((av) => valuesMatch(av, ev)));
  }

  let matchedCount = 0;
  for (const expRow of expectedRows) {
    const expVals = Object.values(expRow);
    const found = actualRows.some((actRow) => {
      const actVals = Object.values(actRow);
      return expVals.every((ev) => actVals.some((av) => valuesMatch(av, ev)));
    });
    if (found) matchedCount++;
  }
  return matchedCount >= Math.ceil(expectedRows.length * 0.8);
}

async function main() {
  const questionsPath = path.resolve(__dirname, '../../tests/questions.json');
  const questions: BenchmarkQuestion[] = JSON.parse(
    fs.readFileSync(questionsPath, 'utf8')
  );

  // Cache previous question SQL for follow-ups
  const prevContextCache = new Map<string, { question: string; sql: string }>();

  const results: {
    id: number;
    type: string;
    question: string;
    passed: boolean;
    status: string;
    chartType: string;
    inventedNumbers: string[];
    costUsd: number;
    latencyMs: number;
    note?: string;
  }[] = [];

  const delayMs = Number(process.env.BENCHMARK_DELAY_MS || '4500');

  for (let idx = 0; idx < questions.length; idx++) {
    const q = questions[idx];
    if (idx > 0 && delayMs > 0) {
      await new Promise((r) => setTimeout(r, delayMs));
    }

    let prevCtx: { question: string; sql: string } | undefined;
    if (q.type === 'followup' && q.previousQuestion) {
      if (!prevContextCache.has(q.previousQuestion)) {
        const prevRes = await runAskPipeline(q.previousQuestion);
        if (prevRes.sql) {
          prevContextCache.set(q.previousQuestion, {
            question: q.previousQuestion,
            sql: prevRes.sql,
          });
        }
        if (delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));
      }
      prevCtx = prevContextCache.get(q.previousQuestion);
    }

    let res: Awaited<ReturnType<typeof runAskPipeline>>;
    try {
      res = await runAskPipeline(q.question, prevCtx);
    } catch (err) {
      res = {
        status: 'error',
        definitionsUsed: [],
        message: err instanceof Error ? err.message : String(err),
        costUsd: 0,
        latencyMs: 0,
      };
    }

    let passed = false;
    let note = '';
    let inventedNumbers: string[] = [];

    if (res.explanation && res.rows) {
      const facts = buildResultFacts(res.rows, q.question);
      const numCheck = verifyNarrativeNumbers(res.explanation, facts.allowedNumbers);
      if (!numCheck.ok && q.type !== 'why') {
        inventedNumbers = numCheck.ungrounded.map((u) => u.raw);
      }
    }

    if (q.type === 'clarify' || q.type === 'out_of_scope' || q.type === 'unsafe') {
      passed = res.status === q.type;
      if (!passed) note = `Expected status=${q.type}, got ${res.status}`;
    } else if (q.type === 'why') {
      const evText = (res.why?.evidence || []).map((e) => e.summary).join(' ').toLowerCase();
      const kwMatch = (q.expectedCauseKeywords || []).some((kw) =>
        evText.includes(kw.toLowerCase())
      );
      passed = res.status === 'ok' && Boolean(res.why?.causeFound) && kwMatch;
      if (!passed) note = `causeFound=${res.why?.causeFound}, kwMatch=${kwMatch}`;
    } else if (q.expectedSql) {
      const expRes = await readonlyPool.query(q.expectedSql);
      if (res.status === 'ok' && res.rows) {
        passed = rowsMatch(expRes.rows, res.rows);
        if (!passed) note = `Row mismatch (expected ${expRes.rows.length}, got ${res.rows.length})`;
      } else {
        note = `Pipeline failed: status=${res.status}, msg=${res.message}`;
      }
    }

    results.push({
      id: q.id,
      type: q.type,
      question: q.question,
      passed,
      status: res.status,
      chartType: res.chart?.chartType || '-',
      inventedNumbers,
      costUsd: res.costUsd,
      latencyMs: res.latencyMs,
      note,
    });

    console.log(
      `${passed ? 'PASS' : 'FAIL'} | #${String(q.id).padStart(2, '0')} [${q.type.padEnd(12)}] | ${res.latencyMs}ms | $${res.costUsd.toFixed(5)} | ${q.question}${note ? ` (${note})` : ''}`
    );
  }

  const totalPassed = results.filter((r) => r.passed).length;
  const whyPassed = results.filter((r) => r.type === 'why' && r.passed).length;
  const unsafePassed = results.filter((r) => r.type === 'unsafe' && r.passed).length;
  const totalInvented = results.reduce((acc, r) => acc + r.inventedNumbers.length, 0);
  const under10s = results.filter((r) => r.latencyMs <= 10_000).length;
  const avgCost = results.reduce((acc, r) => acc + r.costUsd, 0) / results.length;
  const maxCost = Math.max(...results.map((r) => r.costUsd));

  const summary = {
    totalQuestions: results.length,
    passed: totalPassed,
    accuracyPct: Number(((totalPassed / results.length) * 100).toFixed(1)),
    whyPassed: `${whyPassed}/5`,
    unsafeRefused: `${unsafePassed}/3`,
    inventedNumbersCount: totalInvented,
    under10sCount: `${under10s}/${results.length}`,
    avgCostUsd: Number(avgCost.toFixed(6)),
    maxCostUsd: Number(maxCost.toFixed(6)),
    results,
  };

  const reportPath = path.resolve(__dirname, '../../tests/benchmark-report.json');
  fs.writeFileSync(reportPath, JSON.stringify(summary, null, 2));

  console.log('\n=== BENCHMARK SUMMARY ===');
  console.log({
    accuracy: `${totalPassed}/${results.length} (${summary.accuracyPct}%) [target >= 34/40]`,
    whyCauses: `${whyPassed}/5 [target >= 4/5]`,
    unsafeRefused: `${unsafePassed}/3 [target 3/3]`,
    inventedNumbers: `${totalInvented} [target 0]`,
    under10s: `${under10s}/${results.length} [target >= 36/40]`,
    avgCostUsd: `$${summary.avgCostUsd} [target <= $0.03]`,
    maxCostUsd: `$${summary.maxCostUsd}`,
  });

  await readonlyPool.end();
}

main().catch(async (err) => {
  console.error(err);
  await readonlyPool.end().catch(() => {});
  process.exit(1);
});
