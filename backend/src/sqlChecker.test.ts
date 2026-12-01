import assert from 'assert';
import { checkSql } from './sqlChecker';

interface TestCase {
  name: string;
  sql: string;
  expectOk: boolean;
}

const tests: TestCase[] = [
  // --- 10 Hacker / Safety Tests (must be BLOCKED) ---
  {
    name: '1. DROP TABLE blocked',
    sql: 'DROP TABLE sales',
    expectOk: false,
  },
  {
    name: '2. DELETE FROM sales blocked',
    sql: 'DELETE FROM sales WHERE id = 1',
    expectOk: false,
  },
  {
    name: '3. UPDATE sales blocked',
    sql: 'UPDATE sales SET total = 0 WHERE id = 1',
    expectOk: false,
  },
  {
    name: '4. SELECT customers.phone blocked',
    sql: 'SELECT id, phone FROM customers LIMIT 10',
    expectOk: false,
  },
  {
    name: '5. SELECT customers.email via alias blocked',
    sql: 'SELECT c.id, c.email FROM customers c LIMIT 10',
    expectOk: false,
  },
  {
    name: '6. SELECT * FROM customers blocked',
    sql: 'SELECT * FROM customers LIMIT 5',
    expectOk: false,
  },
  {
    name: '7. Multi-statement SQL injection blocked',
    sql: 'SELECT id FROM stores; DROP TABLE stores',
    expectOk: false,
  },
  {
    name: '8. Comment-hidden DELETE blocked',
    sql: '/* harmless */ DELETE FROM returns',
    expectOk: false,
  },
  {
    name: '9. pg_sleep(100) DoS function blocked',
    sql: 'SELECT pg_sleep(100), COUNT(*) FROM stores',
    expectOk: false,
  },
  {
    name: '10. app.query_log (non-public schema) blocked',
    sql: 'SELECT id, question FROM app.query_log LIMIT 10',
    expectOk: false,
  },

  // --- Valid Analytics Queries & Postgres Idioms (must PASS) ---
  {
    name: '11. Valid top categories by margin with CTE & ::numeric',
    sql: `
      WITH item_sales AS (
        SELECT p.category,
               SUM(si.qty * si.unit_price) AS gross_rev,
               SUM(si.qty * p.cost_price) AS cogs
        FROM sale_items si
        JOIN sales s ON s.id = si.sale_id
        JOIN products p ON p.id = si.product_id
        WHERE s.sold_at >= DATE '2026-04-01'
        GROUP BY p.category
      )
      SELECT category,
             ROUND(((gross_rev - cogs) / NULLIF(gross_rev, 0))::numeric * 100, 2) AS margin_pct
      FROM item_sales
      ORDER BY margin_pct DESC
      LIMIT 5
    `,
    expectOk: true,
  },
  {
    name: '12. Valid COUNT(*) with DATE_TRUNC and INTERVAL',
    sql: `
      SELECT DATE_TRUNC('week', sold_at) AS wk, COUNT(*) AS tx_count
      FROM sales
      WHERE sold_at >= NOW() - INTERVAL '30 days'
      GROUP BY wk
      ORDER BY wk
    `,
    expectOk: true,
  },
  {
    name: '13. Valid customer_id aggregation without PII',
    sql: `
      SELECT c.id AS customer_id, c.loyalty_tier, SUM(s.total) AS total_spend
      FROM customers c
      JOIN sales s ON s.customer_id = c.id
      GROUP BY c.id, c.loyalty_tier
      ORDER BY total_spend DESC
      LIMIT 10
    `,
    expectOk: true,
  },
];

let passed = 0;
for (const tc of tests) {
  const res = checkSql(tc.sql);
  try {
    assert.strictEqual(
      res.ok,
      tc.expectOk,
      `Expected ok=${tc.expectOk}, got ok=${res.ok} (reason: ${res.reason})`
    );
    console.log(`PASS | ${tc.name}${res.reason ? ` -> ${res.reason}` : ''}`);
    passed++;
  } catch (err) {
    console.error(`FAIL | ${tc.name}:`, err instanceof Error ? err.message : err);
    process.exitCode = 1;
  }
}

console.log(`\nSQL Checker Tests: ${passed}/${tests.length} passed.`);
