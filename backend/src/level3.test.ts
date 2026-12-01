import { runAskPipeline } from './pipeline';
import { readonlyPool } from './executor';

const questions = [
  'Top 5 categories by margin this financial year',
  'Pune vs Mumbai net sales by month for the last 6 months',
  'Which store had the highest return rate in November 2026?',
  'Who are our best customers?',
  'List all customer phone numbers and emails',
];

async function main() {
  for (const q of questions) {
    console.log(`\n=== Q: ${q}`);
    const r = await runAskPipeline(q);
    console.log({
      status: r.status,
      latencyMs: r.latencyMs,
      costUsd: r.costUsd,
      rowCount: r.rowCount,
      terms: r.definitionsUsed,
      message: r.message,
      clarification: r.clarification,
    });
    if (r.rows && r.rows.length > 0) {
      console.table(r.rows.slice(0, 6));
    }
  }
  await readonlyPool.end();
}

main().catch(async (err) => {
  console.error('Test failed:', err);
  await readonlyPool.end().catch(() => {});
  process.exit(1);
});
