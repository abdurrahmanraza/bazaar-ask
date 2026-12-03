export type ChartType = 'number' | 'line' | 'bar' | 'table';

export interface ChartDecision {
  chartType: ChartType;
  xKey?: string;
  yKeys?: string[];
  seriesKey?: string;
}

const DATE_COL_PATTERN = /^(date|day|week|wk|month|mo|year|fy|period|sold_at|returned_at|sale_date|sale_month|return_date)$/i;
const NON_SERIES_DATE_COL = /^(joined_on|created_at|updated_at|start_date|end_date)$/i;

function isNumericValue(v: unknown): boolean {
  if (typeof v === 'number') return Number.isFinite(v);
  if (typeof v === 'string' && v.trim() !== '') {
    return Number.isFinite(Number(v));
  }
  return false;
}

function isDateColumn(colName: string, rows: Record<string, unknown>[]): boolean {
  if (NON_SERIES_DATE_COL.test(colName)) return false;
  if (DATE_COL_PATTERN.test(colName)) return true;
  const sample = rows[0]?.[colName];
  if (sample instanceof Date) return true;
  if (typeof sample === 'string' && /^\d{4}-\d{2}-\d{2}/.test(sample)) return true;
  return false;
}

/**
 * Deterministic chart chooser (pure code, never AI).
 * Rules:
 * - 1 row, 1 numeric value -> 'number' (single KPI)
 * - Date/time column + numeric column (multi-row) -> 'line'
 * - Category/text column + 1-2 numeric columns (<= 20 rows) -> 'bar'
 * - Everything else -> 'table'
 */
export function chooseChart(
  columns: string[],
  rows: Record<string, unknown>[]
): ChartDecision {
  if (!rows.length || !columns.length) {
    return { chartType: 'table' };
  }

  const numericCols = columns.filter((col) =>
    rows.some((r) => r[col] !== null && r[col] !== undefined && isNumericValue(r[col]))
  );
  const nonNumericCols = columns.filter((col) => !numericCols.includes(col));

  // 1. Single row, single numeric value -> KPI card
  if (rows.length === 1 && columns.length === 1 && numericCols.length === 1) {
    return { chartType: 'number', yKeys: [numericCols[0]] };
  }

  // 2. Time-series -> Line chart (only when series actually form trends, not sparse isolated dots)
  const dateCol = nonNumericCols.find((col) => isDateColumn(col, rows));
  if (dateCol && numericCols.length >= 1 && rows.length > 1) {
    const extraCategoryCol = nonNumericCols.find((col) => col !== dateCol);
    if (extraCategoryCol) {
      const distinctDates = new Set(rows.map((r) => String(r[dateCol] ?? '').slice(0, 10)));
      const countsBySeries = new Map<string, number>();
      for (const r of rows) {
        const key = String(r[extraCategoryCol] ?? '');
        countsBySeries.set(key, (countsBySeries.get(key) ?? 0) + 1);
      }
      const multiPointSeries = Array.from(countsBySeries.values()).filter((c) => c >= 2).length;
      if (distinctDates.size >= 4 && multiPointSeries === 0) {
        return { chartType: 'table' };
      }
    }
    return {
      chartType: 'line',
      xKey: dateCol,
      yKeys: [numericCols[0]],
      seriesKey: extraCategoryCol,
    };
  }

  // 3. Category comparison / ranking -> Bar chart
  if (
    nonNumericCols.length === 1 &&
    numericCols.length >= 1 &&
    rows.length <= 20
  ) {
    return {
      chartType: 'bar',
      xKey: nonNumericCols[0],
      yKeys: [numericCols[numericCols.length - 1]],
    };
  }

  // 4. Detailed records or wide tables -> Table
  return { chartType: 'table' };
}
