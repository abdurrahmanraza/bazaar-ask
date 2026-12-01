import fs from 'fs';
import path from 'path';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import dotenv from 'dotenv';
import { Pool } from 'pg';
import { from as copyFrom } from 'pg-copy-streams';
import { DATA_END_DATE, DATA_START_DATE } from './anomalies.config';

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const SCALE = Number(process.env.SCALE || '0.05');
const SEED = 42;

// Deterministic fast PRNG (Mulberry32)
function createRng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rng = createRng(SEED);
const randInt = (min: number, max: number) =>
  Math.floor(rng() * (max - min + 1)) + min;
const pick = <T>(arr: T[]): T => arr[Math.floor(rng() * arr.length)];

function csvEscape(val: string | number): string {
  const s = String(val);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

async function copyCsvLines(
  pool: Pool,
  tableAndCols: string,
  lineGenerator: () => Iterable<string>
) {
  const client = await pool.connect();
  try {
    const stream = client.query(
      copyFrom(`COPY ${tableAndCols} FROM STDIN WITH (FORMAT csv)`)
    );
    const readable = Readable.from(
      (function* () {
        let batch = '';
        let count = 0;
        for (const line of lineGenerator()) {
          batch += line + '\n';
          count++;
          if (count >= 5000) {
            yield batch;
            batch = '';
            count = 0;
          }
        }
        if (batch.length > 0) yield batch;
      })()
    );
    await pipeline(readable, stream);
  } finally {
    client.release();
  }
}

function parseDate(iso: string): Date {
  return new Date(`${iso}T00:00:00Z`);
}

function formatDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function addDays(d: Date, days: number): Date {
  const out = new Date(d.getTime());
  out.setUTCDate(out.getUTCDate() + days);
  return out;
}

const STORES = [
  { id: 1, name: 'BazaarPlus Baner', city: 'Pune', region: 'West', opened_on: '2021-03-15', size_sqft: 14500 },
  { id: 2, name: 'BazaarPlus Kothrud', city: 'Pune', region: 'West', opened_on: '2021-08-10', size_sqft: 12000 },
  { id: 3, name: 'BazaarPlus Viman Nagar', city: 'Pune', region: 'West', opened_on: '2022-01-20', size_sqft: 16000 },
  { id: 4, name: 'BazaarPlus Wakad', city: 'Pune', region: 'West', opened_on: '2022-11-05', size_sqft: 13200 },
  { id: 5, name: 'BazaarPlus Andheri', city: 'Mumbai', region: 'West', opened_on: '2020-06-12', size_sqft: 18500 },
  { id: 6, name: 'BazaarPlus Bandra', city: 'Mumbai', region: 'West', opened_on: '2021-02-14', size_sqft: 15000 },
  { id: 7, name: 'BazaarPlus Powai', city: 'Mumbai', region: 'West', opened_on: '2022-05-19', size_sqft: 16800 },
  { id: 8, name: 'BazaarPlus Thane', city: 'Mumbai', region: 'West', opened_on: '2023-01-09', size_sqft: 17400 },
  { id: 9, name: 'BazaarPlus Banjara Hills', city: 'Hyderabad', region: 'South', opened_on: '2021-04-22', size_sqft: 15800 },
  { id: 10, name: 'BazaarPlus Madhapur', city: 'Hyderabad', region: 'South', opened_on: '2022-03-11', size_sqft: 16400 },
  { id: 11, name: 'BazaarPlus Jubilee Hills', city: 'Hyderabad', region: 'South', opened_on: '2022-09-30', size_sqft: 14900 },
  { id: 12, name: 'BazaarPlus Gachibowli', city: 'Hyderabad', region: 'South', opened_on: '2023-04-18', size_sqft: 15200 },
];

const CATEGORIES = [
  'Staples & Grains',
  'Snacks & Beverages',
  'Dairy & Bakery',
  'Personal Care',
  'Home & Cleaning',
  'Fresh Produce',
  'Packaged Foods',
  'Baby Care',
  'Health & Wellness',
  'Kitchen & Dining',
  'Spices & Condiments',
  'Frozen & Chilled',
];

const BRANDS = [
  'FreshHarvest',
  'BazaarChoice',
  'DailyPure',
  'SpiceRoute',
  'VitaGlow',
  'CleanHome',
  'CrispBite',
  'PureMorn',
  'UrbanNest',
  'NutriPeak',
];

function buildProducts() {
  const products: Array<{
    id: number;
    name: string;
    category: string;
    brand: string;
    cost_price: number;
    list_price: number;
  }> = [];

  // Product 1 is the designated top SKU for Anomaly 5 (Andheri stock-out)
  products.push({
    id: 1,
    name: 'FreshHarvest Basmati Rice 5kg',
    category: 'Staples & Grains',
    brand: 'FreshHarvest',
    cost_price: 420,
    list_price: 560,
  });

  for (let id = 2; id <= 400; id++) {
    const category = CATEGORIES[(id - 1) % CATEGORIES.length];
    const brand = BRANDS[(id * 3) % BRANDS.length];
    const basePrice = 45 + ((id * 17) % 450);
    const marginPct = 0.18 + ((id % 15) * 0.01);
    const costPrice = Number((basePrice * (1 - marginPct)).toFixed(2));
    products.push({
      id,
      name: `${brand} ${category.split(' ')[0]} Item ${id}`,
      category,
      brand,
      cost_price: costPrice,
      list_price: Number(basePrice.toFixed(2)),
    });
  }
  return products;
}

function buildPromotions() {
  const promos: Array<{
    id: number;
    name: string;
    category: string;
    store_ids: string;
    start_date: string;
    end_date: string;
    discount_pct: number;
  }> = [];

  // Promo 1: Anomaly 2 (Snacks & Beverages +60% spike for 10 days)
  promos.push({
    id: 1,
    name: 'Snacks & Beverages Mega Fest',
    category: 'Snacks & Beverages',
    store_ids: '{1,2,3,4,5,6,7,8,9,10,11,12}',
    start_date: '2026-11-05',
    end_date: '2026-11-14',
    discount_pct: 25,
  });

  const start = parseDate(DATA_START_DATE);
  for (let id = 2; id <= 25; id++) {
    const offset = ((id - 1) * 21) % 510;
    const s = formatDate(addDays(start, offset));
    const e = formatDate(addDays(start, offset + 5));
    // Avoid overlapping Anomaly 2 category/dates
    const cat =
      CATEGORIES[id % CATEGORIES.length] === 'Snacks & Beverages'
        ? 'Dairy & Bakery'
        : CATEGORIES[id % CATEGORIES.length];
    promos.push({
      id,
      name: `Seasonal Deal ${id} - ${cat}`,
      category: cat,
      store_ids: '{1,2,3,4,5,6,7,8,9,10,11,12}',
      start_date: s,
      end_date: e,
      discount_pct: 10 + (id % 3) * 5,
    });
  }
  return promos;
}

function buildStoreEvents() {
  return [
    // Anomaly 1: Baner 4-day partial closure for renovation (17–20 Nov 2026)
    { id: 1, store_id: 1, date: '2026-11-17', type: 'renovation', note: 'Partial closure for renovation (50% floor open)' },
    { id: 2, store_id: 1, date: '2026-11-18', type: 'renovation', note: 'Partial closure for renovation (50% floor open)' },
    { id: 3, store_id: 1, date: '2026-11-19', type: 'renovation', note: 'Partial closure for renovation (50% floor open)' },
    { id: 4, store_id: 1, date: '2026-11-20', type: 'renovation', note: 'Partial closure for renovation (50% floor open)' },
    // Anomaly 4: Staff shortage at 3 Hyderabad stores (26 Oct–08 Nov 2026)
    { id: 5, store_id: 9, date: '2026-10-26', type: 'staff shortage', note: 'Billing & floor staff shortage (2 weeks)' },
    { id: 6, store_id: 10, date: '2026-10-26', type: 'staff shortage', note: 'Billing & floor staff shortage (2 weeks)' },
    { id: 7, store_id: 11, date: '2026-10-26', type: 'staff shortage', note: 'Billing & floor staff shortage (2 weeks)' },
    { id: 8, store_id: 9, date: '2026-11-02', type: 'staff shortage', note: 'Continued staff shortage week 2' },
    { id: 9, store_id: 10, date: '2026-11-02', type: 'staff shortage', note: 'Continued staff shortage week 2' },
    { id: 10, store_id: 11, date: '2026-11-02', type: 'staff shortage', note: 'Continued staff shortage week 2' },
    // Realistic background events
    { id: 11, store_id: 2, date: '2025-09-12', type: 'power cut', note: '2-hour grid maintenance outage' },
    { id: 12, store_id: 6, date: '2025-12-03', type: 'power cut', note: 'Backup generator switchover' },
    { id: 13, store_id: 3, date: '2026-02-15', type: 'renovation', note: 'Aisle lighting upgrade (overnight)' },
    { id: 14, store_id: 7, date: '2026-05-08', type: 'closure', note: 'Half-day civic water line work' },
    { id: 15, store_id: 12, date: '2026-07-21', type: 'power cut', note: 'Heavy rain transformer trip' },
  ];
}

function seasonalityFactor(dateStr: string, dayOfWeek: number): number {
  let factor = 1.0;
  // Weekend boost (Fri/Sat/Sun)
  if (dayOfWeek === 5 || dayOfWeek === 6 || dayOfWeek === 0) factor *= 1.24;
  // Monsoon dip (Jun–Sep)
  const month = Number(dateStr.slice(5, 7));
  if (month >= 6 && month <= 9) factor *= 0.9;
  // Diwali peaks (mid-Oct to early-Nov) & Eid (late Mar)
  if ((dateStr >= '2025-10-15' && dateStr <= '2025-10-28') || (dateStr >= '2026-10-18' && dateStr <= '2026-10-31')) {
    factor *= 1.32;
  }
  if (dateStr >= '2026-03-18' && dateStr <= '2026-03-25') {
    factor *= 1.22;
  }
  return factor;
}

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is required in .env');
  }

  const pool = new Pool({ connectionString });
  const startMs = Date.now();
  console.log(`Seeding BazaarAsk database (SCALE=${SCALE}, seed=${SEED})...`);

  // Apply schema & roles first
  const schemaSql = fs.readFileSync(path.resolve(__dirname, 'schema.sql'), 'utf8');
  const rolesSql = fs.readFileSync(path.resolve(__dirname, 'roles.sql'), 'utf8');
  await pool.query(schemaSql);
  await pool.query(rolesSql);

  // Clean slate for idempotency
  await pool.query(
    'TRUNCATE returns, sale_items, sales, footfall, store_events, promotions, customers, products, stores RESTART IDENTITY CASCADE'
  );

  // 1. Stores
  await copyCsvLines(pool, 'stores (id, name, city, region, opened_on, size_sqft)', function* () {
    for (const s of STORES) {
      yield [s.id, csvEscape(s.name), s.city, s.region, s.opened_on, s.size_sqft].join(',');
    }
  });

  // 2. Products
  const products = buildProducts();
  const snackProductIds = products.filter((p) => p.category === 'Snacks & Beverages').map((p) => p.id);
  const freshHarvestIds = new Set(products.filter((p) => p.brand === 'FreshHarvest').map((p) => p.id));

  await copyCsvLines(pool, 'products (id, name, category, brand, cost_price, list_price)', function* () {
    for (const p of products) {
      yield [p.id, csvEscape(p.name), csvEscape(p.category), csvEscape(p.brand), p.cost_price, p.list_price].join(',');
    }
  });

  // 3. Customers (20,000)
  const tiers = ['Bronze', 'Silver', 'Gold', 'Platinum'];
  const cities = ['Pune', 'Mumbai', 'Hyderabad'];
  await copyCsvLines(pool, 'customers (id, loyalty_tier, city, joined_on, phone, email)', function* () {
    const baseJoin = parseDate('2021-01-01');
    for (let id = 1; id <= 20000; id++) {
      const tier = tiers[id % 10 === 0 ? 3 : id % 5 === 0 ? 2 : id % 2 === 0 ? 1 : 0];
      const city = cities[id % 3];
      const joined = formatDate(addDays(baseJoin, id % 1400));
      const phone = `+9198${String(10000000 + id).slice(-8)}`;
      const email = `customer${id}@example.test`;
      yield [id, tier, city, joined, phone, email].join(',');
    }
  });

  // 4. Promotions & Store Events
  const promos = buildPromotions();
  await copyCsvLines(pool, 'promotions (id, name, category, store_ids, start_date, end_date, discount_pct)', function* () {
    for (const pr of promos) {
      yield [pr.id, csvEscape(pr.name), csvEscape(pr.category), csvEscape(pr.store_ids), pr.start_date, pr.end_date, pr.discount_pct].join(',');
    }
  });

  const events = buildStoreEvents();
  await copyCsvLines(pool, 'store_events (id, store_id, date, type, note)', function* () {
    for (const ev of events) {
      yield [ev.id, ev.store_id, ev.date, csvEscape(ev.type), csvEscape(ev.note)].join(',');
    }
  });

  // 5. Generate 18 months of daily footfall + sales + sale_items + returns
  // Target: ~228 sales/store/day at SCALE=1 => 12 * 548 * 228 ≈ 1.50M sales
  const startDate = parseDate(DATA_START_DATE);
  const endDate = parseDate(DATA_END_DATE);
  const baseDailyTxPerStore = 228 * SCALE;

  let nextSaleId = 1;
  let nextReturnId = 1;

  // Stream footfall first, and collect daily sale plans compactly or stream sales/items/returns in chunks
  const footfallLines: string[] = [];
  const salesLines: string[] = [];
  const saleItemLines: string[] = [];
  const returnLines: string[] = [];

  async function flushSalesChunk() {
    if (salesLines.length > 0) {
      const chunk = salesLines.splice(0, salesLines.length);
      await copyCsvLines(pool, 'sales (id, store_id, customer_id, sold_at, total, discount)', () => chunk);
    }
    if (saleItemLines.length > 0) {
      const chunk = saleItemLines.splice(0, saleItemLines.length);
      await copyCsvLines(pool, 'sale_items (sale_id, product_id, qty, unit_price)', () => chunk);
    }
    if (returnLines.length > 0) {
      const chunk = returnLines.splice(0, returnLines.length);
      await copyCsvLines(pool, 'returns (id, sale_id, product_id, qty, reason, returned_at)', () => chunk);
    }
  }

  const returnReasons = ['wrong size', 'changed mind', 'defective', 'expired'];

  for (let d = startDate; d <= endDate; d = addDays(d, 1)) {
    const dateStr = formatDate(d);
    const dow = d.getUTCDay();
    const season = seasonalityFactor(dateStr, dow);

    const isAnomaly2 = dateStr >= '2026-11-05' && dateStr <= '2026-11-14'; // Snacks & Beverages +60%
    const isAnomaly3 = dateStr >= '2026-10-15' && dateStr <= '2026-11-14'; // FreshHarvest 3x returns
    const isAnomaly4 = dateStr >= '2026-10-26' && dateStr <= '2026-11-08'; // Hyderabad -15%

    for (const store of STORES) {
      let storeFactor = 1.0;
      let footfallFactor = 1.0;

      // Anomaly 1: Baner (store 1) drops ~30% over week 2026-11-16..2026-11-22
      if (store.id === 1 && dateStr >= '2026-11-17' && dateStr <= '2026-11-20') {
        storeFactor *= 0.48; // 4 days at ~48% => ~30% weekly drop
        footfallFactor *= 0.5;
      }

      // Anomaly 4: Hyderabad stores (9..12) drop ~15% for 2 weeks
      if (isAnomaly4 && store.city === 'Hyderabad') {
        storeFactor *= 0.85;
        footfallFactor *= 0.88;
      }

      // Anomaly 5: Andheri (store 5) footfall +40%, sales flat (2026-11-09..2026-11-15)
      const isAndheriStockOut = store.id === 5 && dateStr >= '2026-11-09' && dateStr <= '2026-11-15';
      if (isAndheriStockOut) {
        footfallFactor *= 1.4;
      }

      const txCount = Math.max(1, Math.round(baseDailyTxPerStore * season * storeFactor * (0.94 + rng() * 0.12)));
      const visitors = Math.max(
        txCount + 5,
        Math.round((txCount / 0.42) * (footfallFactor / storeFactor) * (0.95 + rng() * 0.1))
      );
      footfallLines.push(`${store.id},${dateStr},${visitors}`);

      for (let t = 0; t < txCount; t++) {
        const saleId = nextSaleId++;
        const customerId = randInt(1, 20000);
        const hour = randInt(9, 21);
        const min = randInt(0, 59);
        const soldAt = `${dateStr} ${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}:00`;

        const itemCount = randInt(1, 6);
        const usedProductIds = new Set<number>();
        let saleGross = 0;
        let saleDiscount = 0;

        for (let k = 0; k < itemCount; k++) {
          let productId: number;
          // Anomaly 2: boost Snacks & Beverages frequency during 05–14 Nov
          if (isAnomaly2 && rng() < 0.22) {
            productId = pick(snackProductIds);
          } else if (!isAndheriStockOut && store.id === 5 && k === 0 && rng() < 0.15) {
            // Make product 1 a popular top SKU in Andheri normally
            productId = 1;
          } else {
            productId = randInt(1, 400);
          }

          // Anomaly 5: product_id=1 out of stock (zero sales) in Andheri during 09–15 Nov
          if (isAndheriStockOut && productId === 1) {
            productId = randInt(2, 400);
          }

          if (usedProductIds.has(productId)) continue;
          usedProductIds.add(productId);

          const product = products[productId - 1];
          const qty = randInt(1, 3);
          const isPromoItem = isAnomaly2 && product.category === 'Snacks & Beverages';
          const discRate = isPromoItem ? 0.25 : rng() < 0.15 ? 0.05 : 0;
          const unitPrice = Number((product.list_price * (1 - discRate)).toFixed(2));
          const lineTotal = unitPrice * qty;
          saleGross += lineTotal;
          saleDiscount += Number(((product.list_price - unitPrice) * qty).toFixed(2));

          saleItemLines.push(`${saleId},${productId},${qty},${unitPrice}`);

          // Returns: baseline ~3%; Anomaly 3: FreshHarvest triples (~9.5%)
          const isFreshHarvestDamage = isAnomaly3 && freshHarvestIds.has(productId);
          const returnProb = isFreshHarvestDamage ? 0.095 : 0.03;
          if (rng() < returnProb) {
            const retId = nextReturnId++;
            const retDate = formatDate(addDays(d, randInt(1, 3)));
            const retQty = qty > 1 && rng() < 0.5 ? 1 : qty;
            const reason = isFreshHarvestDamage ? 'damaged packaging' : pick(returnReasons);
            returnLines.push(`${retId},${saleId},${productId},${retQty},${csvEscape(reason)},${retDate} 14:00:00`);
          }
        }

        salesLines.push(
          `${saleId},${store.id},${customerId},${soldAt},${saleGross.toFixed(2)},${saleDiscount.toFixed(2)}`
        );
      }
    }

    if (salesLines.length >= 25000) {
      await flushSalesChunk();
    }
  }

  await flushSalesChunk();
  await copyCsvLines(pool, 'footfall (store_id, date, visitors)', () => footfallLines);

  console.log('Running ANALYZE for query planner statistics...');
  await pool.query('ANALYZE;');

  const elapsedSec = ((Date.now() - startMs) / 1000).toFixed(1);
  console.log(`Done! Generated ${nextSaleId - 1} sales and ${nextReturnId - 1} returns in ${elapsedSec}s.`);
  await pool.end();
}

main().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
