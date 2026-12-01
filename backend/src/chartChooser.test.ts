import assert from 'assert';
import { chooseChart } from './chartChooser';

const cases = [
  {
    name: '1. Single scalar row -> number',
    columns: ['net_sales'],
    rows: [{ net_sales: '1250000.50' }],
    expected: 'number',
  },
  {
    name: '2. Monthly trend with date column -> line',
    columns: ['month', 'city', 'net_sales'],
    rows: [
      { month: '2026-06-01T00:00:00.000Z', city: 'Mumbai', net_sales: '2603566.10' },
      { month: '2026-06-01T00:00:00.000Z', city: 'Pune', net_sales: '2540342.15' },
    ],
    expected: 'line',
  },
  {
    name: '3. Top 5 categories -> bar',
    columns: ['category', 'net_sales', 'margin_pct'],
    rows: [
      { category: 'Baby Care', net_sales: '5262053', margin_pct: '25.76' },
      { category: 'Spices', net_sales: '5265183', margin_pct: '25.19' },
    ],
    expected: 'bar',
  },
  {
    name: '4. Detailed multi-column records -> table',
    columns: ['customer_id', 'loyalty_tier', 'city', 'total_spend'],
    rows: [
      { customer_id: 12, loyalty_tier: 'Platinum', city: 'Pune', total_spend: '45000' },
      { customer_id: 18, loyalty_tier: 'Gold', city: 'Mumbai', total_spend: '39000' },
    ],
    expected: 'table',
  },
  {
    name: '5. Empty rows -> table',
    columns: ['category', 'net_sales'],
    rows: [],
    expected: 'table',
  },
];

let passed = 0;
for (const tc of cases) {
  const res = chooseChart(tc.columns, tc.rows);
  assert.strictEqual(res.chartType, tc.expected, `${tc.name}: expected ${tc.expected}, got ${res.chartType}`);
  console.log(`PASS | ${tc.name} -> ${res.chartType}`);
  passed++;
}
console.log(`\nChart Chooser Tests: ${passed}/${cases.length} passed.`);
