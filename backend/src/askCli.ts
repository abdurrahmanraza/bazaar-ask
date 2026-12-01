import { runAskPipeline } from './pipeline';
import { readonlyPool } from './executor';

async function main() {
  const question = process.argv.slice(2).join(' ').trim();
  if (!question) {
    console.error('Usage: npm run ask -- "Your business question here"');
    process.exit(1);
  }

  console.log(`\nQuestion: ${question}\n`);
  const res = await runAskPipeline(question);

  console.log(`Status   : ${res.status}`);
  console.log(`Latency  : ${res.latencyMs} ms`);
  console.log(`AI Cost  : $${res.costUsd.toFixed(6)}`);
  if (res.definitionsUsed.length > 0) {
    console.log(`Terms    : ${res.definitionsUsed.join(', ')}`);
  }
  if (res.chart) {
    console.log(`Chart    : ${res.chart.chartType} (x=${res.chart.xKey || '-'}, y=${res.chart.yKeys?.join(',') || '-'})`);
  }
  if (res.explanation) {
    console.log(`\nExplanation:\n${res.explanation}`);
  }
  if (res.sql) {
    console.log(`\nSQL:\n${res.sql}\n`);
  }
  if (res.rows) {
    console.log(`Rows (${res.rowCount}):`);
    console.table(res.rows.slice(0, 15));
  }
  if (res.clarification) {
    console.log(`Clarify  : ${res.clarification.question}`);
    console.log(`Options  : ${res.clarification.options.join(' | ')}`);
  }
  if (res.message) {
    console.log(`Message  : ${res.message}`);
  }

  await readonlyPool.end();
}

main().catch(async (err) => {
  console.error('Error:', err instanceof Error ? err.message : err);
  await readonlyPool.end().catch(() => {});
  process.exit(1);
});
