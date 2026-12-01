import assert from 'assert';
import { buildResultFacts, verifyNarrativeNumbers, formatInrIndian } from './numberChecker';

const rows = [
  { category: 'Baby Care', net_sales: '5262053.35', margin_pct: '25.76' },
  { category: 'Spices & Condiments', net_sales: '5265183.90', margin_pct: '25.19' },
];
const question = 'Top 5 categories by margin this financial year';
const facts = buildResultFacts(rows, question);

// 1. Valid narrative with Indian lakh formatting & question number "5"
const goodText =
  'Among the top 5 categories, Baby Care leads with a 25.76% gross margin and ₹52.62 lakh in net sales, followed closely by Spices & Condiments at 25.19%.';
const goodCheck = verifyNarrativeNumbers(goodText, facts.allowedNumbers);
assert.strictEqual(goodCheck.ok, true, `Expected goodText to pass, got ungrounded: ${JSON.stringify(goodCheck.ungrounded)}`);
console.log('PASS | 1. Valid lakh & percentage narrative accepted');

// 2. Hallucinated / invented number must be caught!
const badText =
  'Baby Care had a 25.76% margin and grew by 48.5% compared to last year, reaching ₹95 lakh.';
const badCheck = verifyNarrativeNumbers(badText, facts.allowedNumbers);
assert.strictEqual(badCheck.ok, false, 'Expected hallucinated numbers (48.5%, 95 lakh) to be rejected');
assert.ok(badCheck.ungrounded.length >= 2, 'Expected at least 2 ungrounded numbers');
console.log('PASS | 2. Hallucinated numbers caught ->', badCheck.ungrounded.map((u) => u.raw));

// 3. INR formatting helper check
assert.strictEqual(formatInrIndian(5262053.35), '₹52.62 lakh');
assert.strictEqual(formatInrIndian(14500000), '₹1.45 crore');
console.log('PASS | 3. Indian rupee formatting (lakh / crore) verified');

console.log('\nNumber Checker Tests: 3/3 passed.');
