import path from 'path';
import dotenv from 'dotenv';
import { Pool } from 'pg';

dotenv.config({ path: path.resolve(__dirname, '../.env') });

async function main() {
  const adminPool = new Pool({ connectionString: process.env.DATABASE_URL });
  const roUrl = new URL(process.env.DATABASE_URL!);
  roUrl.username = 'bazaar_readonly';
  roUrl.password = 'bazaar_readonly_pass';
  const roPool = new Pool({ connectionString: roUrl.toString() });

  console.log('--- Table Counts ---');
  for (const t of ['stores', 'products', 'customers', 'promotions', 'sales', 'sale_items', 'returns', 'store_events', 'footfall']) {
    const r = await adminPool.query(`SELECT COUNT(*)::int AS c FROM ${t}`);
    console.log(`${t}: ${r.rows[0].c}`);
  }

  console.log('\n--- Anomaly 1: Baner Store (id=1) 16-22 Nov vs 09-15 Nov 2026 ---');
  const a1 = await adminPool.query(`
    SELECT
      SUM(CASE WHEN sold_at >= '2026-11-09' AND sold_at < '2026-11-16' THEN total ELSE 0 END)::numeric(12,2) AS prev_week,
      SUM(CASE WHEN sold_at >= '2026-11-16' AND sold_at < '2026-11-23' THEN total ELSE 0 END)::numeric(12,2) AS anom_week
    FROM sales WHERE store_id = 1
  `);
  const a1Prev = Number(a1.rows[0].prev_week);
  const a1Cur = Number(a1.rows[0].anom_week);
  console.log(`prev=${a1Prev}, cur=${a1Cur}, change=${(((a1Cur - a1Prev) / a1Prev) * 100).toFixed(1)}%`);

  console.log('\n--- Anomaly 2: Snacks & Beverages 05-14 Nov vs 26 Oct-04 Nov 2026 ---');
  const a2 = await adminPool.query(`
    SELECT
      SUM(CASE WHEN s.sold_at >= '2026-10-26' AND s.sold_at < '2026-11-05' THEN si.qty * si.unit_price ELSE 0 END)::numeric(12,2) AS prev_10d,
      SUM(CASE WHEN s.sold_at >= '2026-11-05' AND s.sold_at < '2026-11-15' THEN si.qty * si.unit_price ELSE 0 END)::numeric(12,2) AS anom_10d
    FROM sale_items si
    JOIN sales s ON s.id = si.sale_id
    JOIN products p ON p.id = si.product_id
    WHERE p.category = 'Snacks & Beverages'
  `);
  const a2Prev = Number(a2.rows[0].prev_10d);
  const a2Cur = Number(a2.rows[0].anom_10d);
  console.log(`prev=${a2Prev}, cur=${a2Cur}, change=${(((a2Cur - a2Prev) / a2Prev) * 100).toFixed(1)}%`);

  console.log('\n--- Anomaly 3: FreshHarvest returns 15 Oct-14 Nov vs 15 Sep-14 Oct 2026 ---');
  const a3 = await adminPool.query(`
    SELECT
      COUNT(CASE WHEN r.returned_at >= '2026-09-15' AND r.returned_at < '2026-10-15' THEN 1 END)::int AS prev_returns,
      COUNT(CASE WHEN r.returned_at >= '2026-10-15' AND r.returned_at < '2026-11-15' THEN 1 END)::int AS anom_returns
    FROM returns r
    JOIN products p ON p.id = r.product_id
    WHERE p.brand = 'FreshHarvest'
  `);
  console.log(a3.rows[0]);

  console.log('\n--- Anomaly 4: Hyderabad 26 Oct-08 Nov vs 12-25 Oct 2026 ---');
  const a4 = await adminPool.query(`
    SELECT
      SUM(CASE WHEN s.sold_at >= '2026-10-12' AND s.sold_at < '2026-10-26' THEN s.total ELSE 0 END)::numeric(12,2) AS prev_2w,
      SUM(CASE WHEN s.sold_at >= '2026-10-26' AND s.sold_at < '2026-11-09' THEN s.total ELSE 0 END)::numeric(12,2) AS anom_2w
    FROM sales s
    JOIN stores st ON st.id = s.store_id
    WHERE st.city = 'Hyderabad'
  `);
  const a4Prev = Number(a4.rows[0].prev_2w);
  const a4Cur = Number(a4.rows[0].anom_2w);
  console.log(`prev=${a4Prev}, cur=${a4Cur}, change=${(((a4Cur - a4Prev) / a4Prev) * 100).toFixed(1)}%`);

  console.log('\n--- Anomaly 5: Andheri (id=5) 09-15 Nov vs 02-08 Nov 2026 (footfall vs sales vs product_id=1) ---');
  const a5 = await adminPool.query(`
    SELECT
      (SELECT SUM(visitors) FROM footfall WHERE store_id = 5 AND date >= '2026-11-02' AND date <= '2026-11-08')::int AS prev_footfall,
      (SELECT SUM(visitors) FROM footfall WHERE store_id = 5 AND date >= '2026-11-09' AND date <= '2026-11-15')::int AS anom_footfall,
      (SELECT SUM(total) FROM sales WHERE store_id = 5 AND sold_at >= '2026-11-02' AND sold_at < '2026-11-09')::numeric(12,2) AS prev_sales,
      (SELECT SUM(total) FROM sales WHERE store_id = 5 AND sold_at >= '2026-11-09' AND sold_at < '2026-11-16')::numeric(12,2) AS anom_sales,
      (SELECT COUNT(*)::int FROM sale_items si JOIN sales s ON s.id = si.sale_id WHERE s.store_id = 5 AND si.product_id = 1 AND s.sold_at >= '2026-11-09' AND s.sold_at < '2026-11-16') AS prod1_sales
  `);
  console.log(a5.rows[0]);

  console.log('\n--- Readonly Security Tests (bazaar_readonly) ---');
  const okRes = await roPool.query('SELECT id, loyalty_tier, city FROM customers LIMIT 1');
  console.log('Allowed customer columns OK:', okRes.rows[0]);

  for (const [label, sql] of [
    ['SELECT phone', 'SELECT phone FROM customers LIMIT 1'],
    ['SELECT email', 'SELECT email FROM customers LIMIT 1'],
    ['DELETE sales', 'DELETE FROM sales WHERE id = 1'],
  ]) {
    try {
      await roPool.query(sql);
      throw new Error(`SECURITY FAILURE: ${label} was allowed!`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.log(`${label} blocked as expected -> ${msg}`);
    }
  }

  await adminPool.end();
  await roPool.end();
}

main().catch((err) => {
  console.error('Verification failed:', err);
  process.exit(1);
});
