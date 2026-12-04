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
  status: 'ok' | 'clarify' | 'chat' | 'out_of_scope' | 'unsafe' | 'error';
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

const MONTHS_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

export function formatHumanDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
  if (!m) return iso;
  const year = m[1];
  const monthIdx = Number(m[2]) - 1;
  const day = Number(m[3]);
  const mon = MONTHS_SHORT[monthIdx] || m[2];
  return `${day} ${mon} ${year}`;
}

export function formatHumanRange(startIso: string, endIso: string): string {
  const m1 = /^(\d{4})-(\d{2})-(\d{2})/.exec(startIso.trim());
  const m2 = /^(\d{4})-(\d{2})-(\d{2})/.exec(endIso.trim());
  if (!m1 || !m2) return `${startIso} – ${endIso}`;
  const [y1, mo1, d1] = [m1[1], Number(m1[2]), Number(m1[3])];
  const [y2, mo2, d2] = [m2[1], Number(m2[2]), Number(m2[3])];
  const mon1 = MONTHS_SHORT[mo1 - 1] || m1[2];
  const mon2 = MONTHS_SHORT[mo2 - 1] || m2[2];

  // Monthly series (e.g., 2026-06-01 to 2026-11-01)
  if (d1 === 1 && d2 === 1 && (y1 !== y2 || mo1 !== mo2)) {
    return `${mon1} ${y1} – ${mon2} ${y2}`;
  }
  if (y1 === y2) {
    return `${d1} ${mon1} – ${d2} ${mon2} ${y1}`;
  }
  return `${d1} ${mon1} ${y1} – ${d2} ${mon2} ${y2}`;
}

export function formatPeriodText(text: string): string {
  const matches = text.match(/\b\d{4}-\d{2}-\d{2}\b/g);
  if (!matches || matches.length === 0) return text;
  if (matches.length === 1) return formatHumanDate(matches[0]);
  return formatHumanRange(matches[0], matches[matches.length - 1]);
}
