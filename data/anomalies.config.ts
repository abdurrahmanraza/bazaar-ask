export type AnomalySpec = {
  id: number;
  title: string;
  description: string;
  startDate: string;
  endDate: string;
  expectedChange: string;
  recordedCause: string;
  evidenceTable: 'store_events' | 'promotions' | 'returns' | 'sale_items';
  storeIds?: number[];
  category?: string;
  brand?: string;
  outOfStockProductId?: number;
};

export const DATA_START_DATE = '2025-06-01';
export const DATA_END_DATE = '2026-11-30'; // 18 months ending 30 Nov 2026

export const PLANTED_ANOMALIES: AnomalySpec[] = [
  {
    id: 1,
    title: 'Baner Store ~30% Weekly Sales Drop',
    description: 'BazaarPlus Baner (Pune) sales drop ~30% for one week (16–22 Nov 2026).',
    startDate: '2026-11-16',
    endDate: '2026-11-22',
    expectedChange: '-29% to -31% net sales vs prior week',
    recordedCause: '4-day partial closure for store renovation (17–20 Nov 2026)',
    evidenceTable: 'store_events',
    storeIds: [1],
  },
  {
    id: 2,
    title: 'Snacks & Beverages ~60% 10-Day Spike',
    description: 'Snacks & Beverages category spikes ~60% for 10 days (05–14 Nov 2026).',
    startDate: '2026-11-05',
    endDate: '2026-11-14',
    expectedChange: '+55% to +65% net sales vs prior 10 days',
    recordedCause: 'Category-wide 25% promotional discount across all 12 stores',
    evidenceTable: 'promotions',
    category: 'Snacks & Beverages',
  },
  {
    id: 3,
    title: 'FreshHarvest Brand Returns Triple for 1 Month',
    description: 'Returns for FreshHarvest brand triple (~9-10% vs ~3% baseline) from 15 Oct to 14 Nov 2026.',
    startDate: '2026-10-15',
    endDate: '2026-11-14',
    expectedChange: '~3x return rate compared to prior month',
    recordedCause: 'returns.reason = "damaged packaging"',
    evidenceTable: 'returns',
    brand: 'FreshHarvest',
  },
  {
    id: 4,
    title: 'Hyderabad Stores ~15% 2-Week Drop',
    description: 'All Hyderabad stores fall ~15% for two weeks (26 Oct–08 Nov 2026).',
    startDate: '2026-10-26',
    endDate: '2026-11-08',
    expectedChange: '-14% to -16% net sales across Hyderabad vs prior 2 weeks',
    recordedCause: 'Staff shortage at 3 Hyderabad stores (Banjara Hills, Madhapur, Jubilee Hills)',
    evidenceTable: 'store_events',
    storeIds: [9, 10, 11, 12],
  },
  {
    id: 5,
    title: 'Andheri Store Footfall Up, Sales Flat (Top SKU Stock-out)',
    description: 'BazaarPlus Andheri (Mumbai) footfall rises ~40% while sales stay flat (09–15 Nov 2026).',
    startDate: '2026-11-09',
    endDate: '2026-11-15',
    expectedChange: 'Footfall +40%, net sales flat (~0% change); top product has 0 sales',
    recordedCause: 'Top product (FreshHarvest Basmati Rice 5kg, product_id=1) out of stock (zero sales)',
    evidenceTable: 'sale_items',
    storeIds: [5],
    outOfStockProductId: 1,
  },
];
