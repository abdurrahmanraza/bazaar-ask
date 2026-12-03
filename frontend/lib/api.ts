export const API_URL =
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

export type ChartType = 'number' | 'line' | 'bar' | 'table';

export interface ChartDecision {
  chartType: ChartType;
  xKey?: string;
  yKeys?: string[];
  seriesKey?: string;
}

export interface WhyEvidenceItem {
  source: 'store_events' | 'promotions' | 'returns' | 'stock_out' | 'footfall';
  summary: string;
}

export interface AskResponse {
  queryLogId?: number | null;
  status: 'ok' | 'clarify' | 'out_of_scope' | 'unsafe' | 'error';
  sql?: string;
  definitionsUsed: string[];
  rows?: Record<string, unknown>[];
  columns?: string[];
  rowCount?: number;
  chart?: ChartDecision;
  explanation?: string | null;
  why?: {
    metric: string;
    period: string;
    previousPeriod: string;
    prevValue: number;
    curValue: number;
    pctChange: number;
    evidence: WhyEvidenceItem[];
    causeFound: boolean;
  };
  clarification?: { question: string; options: string[] };
  message?: string;
  costUsd: number;
  latencyMs: number;
}

export function formatIndianNumber(val: unknown, colName = ''): string {
  const num = Number(val);
  if (!Number.isFinite(num)) return String(val ?? '');
  if (/^(id|.*_id)$/i.test(colName.trim())) {
    return String(Math.trunc(num));
  }
  const isNonCurrency =
    /count|qty|quantity|transactions|visitors|footfall|orders|items|pct|percent|rate|margin|days|id$/i.test(
      colName
    );
  const isCurrency =
    !isNonCurrency &&
    /sales|rev|revenue|amount|spend|cost|value|profit|abv|basket|discount|inr|\btotal\b/i.test(
      colName.replace(/_/g, ' ')
    );
  const abs = Math.abs(num);
  if (isCurrency) {
    const sign = num < 0 ? '-' : '';
    if (abs >= 1e7) return `${sign}₹${(abs / 1e7).toFixed(2)} Cr`;
    if (abs >= 1e5) return `${sign}₹${(abs / 1e5).toFixed(2)} L`;
    const hasDecimals = Math.round(abs * 100) % 100 !== 0;
    return `${sign}₹${abs.toLocaleString('en-IN', {
      minimumFractionDigits: hasDecimals ? 2 : 0,
      maximumFractionDigits: 2,
    })}`;
  }
  if (/pct|percent|rate|margin/i.test(colName)) {
    return `${num.toLocaleString('en-IN', { maximumFractionDigits: 2 })}%`;
  }
  return num.toLocaleString('en-IN', { maximumFractionDigits: 2 });
}
