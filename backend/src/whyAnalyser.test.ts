import { analyzeWhyQuestion } from './whyAnalyser';
import { readonlyPool } from './executor';

const whyQuestions = [
  'Why did Baner store sales drop from Nov 16 to Nov 22, 2026?',
  'Why did Snacks & Beverages sales spike from Nov 5 to Nov 14, 2026?',
  'Why did FreshHarvest returns increase from Oct 15 to Nov 14, 2026?',
  'Why did Hyderabad stores sales fall from Oct 26 to Nov 8, 2026?',
  'Why did Andheri store have high footfall but flat sales from Nov 9 to Nov 15, 2026?',
];

async function main() {
  let foundCount = 0;
  for (const q of whyQuestions) {
    console.log(`\n=== WHY: ${q}`);
    const res = await analyzeWhyQuestion(q);
    console.log({
      status: res.status,
      pctChange: res.why ? `${res.why.pctChange}%` : '-',
      causeFound: res.why?.causeFound ?? false,
      latencyMs: res.latencyMs,
      costUsd: res.costUsd,
      evidence: (res.why?.evidence || []).map((e) => `[${e.source}] ${e.summary}`),
      explanation: res.explanation,
    });
    if (res.why?.causeFound) foundCount++;
  }
  console.log(`\nWhy Analyser: ${foundCount}/${whyQuestions.length} anomalies found with evidence.`);
  await readonlyPool.end();
}

main().catch(async (err) => {
  console.error(err);
  await readonlyPool.end().catch(() => {});
  process.exit(1);
});
