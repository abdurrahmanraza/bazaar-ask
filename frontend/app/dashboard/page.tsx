'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
} from 'recharts';
import { PinOff, RefreshCw } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { API_URL, ChartDecision, formatIndianNumber } from '@/lib/api';

interface PinRow {
  id: number;
  title: string;
  question: string;
  chart_type: string;
  last_result?: {
    columns?: string[];
    rows?: Record<string, unknown>[];
    chart?: ChartDecision;
  };
  last_refreshed_at: string;
}

const SERIES_COLORS = ['#0D9488', '#334155', '#D97706', '#2563EB'];

function isNumericValue(val: unknown): boolean {
  if (typeof val === 'number') return Number.isFinite(val);
  if (typeof val === 'string') {
    const trimmed = val.trim();
    return trimmed !== '' && /^-?\d+(\.\d+)?$/.test(trimmed);
  }
  return false;
}

function formatCellValue(val: unknown, colName = ''): string {
  if (val === null || val === undefined || val === '') return '—';
  if (isNumericValue(val)) return formatIndianNumber(val, colName);
  const str = String(val);
  if (/^\d{4}-\d{2}-\d{2}T/.test(str)) return str.slice(0, 10);
  return str;
}

function formatShortLabel(val: unknown): string {
  const str = String(val ?? '');
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);
  return str;
}

function buildDashboardLineData(
  rows: Record<string, unknown>[],
  xKey: string,
  yKey: string,
  seriesKey?: string
): { data: Record<string, unknown>[]; series: string[] } {
  if (!seriesKey) {
    const data = rows
      .slice(0, 30)
      .map((r) => ({
        x: formatShortLabel(r[xKey]),
        [yKey]: Number(r[yKey] || 0),
      }))
      .sort((a, b) => String(a.x).localeCompare(String(b.x)));
    return { data, series: [yKey] };
  }

  const seriesSet = new Set<string>();
  const byX = new Map<string, Record<string, unknown>>();

  for (const r of rows.slice(0, 60)) {
    const x = formatShortLabel(r[xKey]);
    const s = String(r[seriesKey] ?? 'Series');
    seriesSet.add(s);
    const entry = byX.get(x) || { x };
    entry[s] = Number(r[yKey] || 0);
    byX.set(x, entry);
  }

  const data = Array.from(byX.values()).sort((a, b) =>
    String(a.x).localeCompare(String(b.x))
  );
  return { data, series: Array.from(seriesSet).slice(0, 4) };
}

function renderPinBody(pin: PinRow) {
  const rows = pin.last_result?.rows || [];
  const cols =
    pin.last_result?.columns && pin.last_result.columns.length > 0
      ? pin.last_result.columns
      : rows[0]
      ? Object.keys(rows[0])
      : [];
  const chart = pin.last_result?.chart;
  const xKey = chart?.xKey || cols[0];
  const yKeys = chart?.yKeys && chart.yKeys.length > 0 ? chart.yKeys : [cols[cols.length - 1]];
  const yKey = yKeys[0];

  if (rows.length === 0 || cols.length === 0) {
    return (
      <p className="text-xs text-[#64748B]">
        No matching rows returned — click Refresh All or open in Ask.
      </p>
    );
  }

  // 1. Single-row, single-column KPI (regardless of chart_type)
  if (rows.length === 1 && cols.length === 1) {
    return (
      <div className="rounded-xl bg-[#F0FDFA] border border-[#CCFBF1] p-4">
        <div className="text-[11px] font-semibold uppercase text-[#0F766E]">
          {cols[0].replace(/_/g, ' ')}
        </div>
        <div className="mt-1 text-3xl font-bold text-[#0F172A] tabular-nums">
          {formatCellValue(rows[0][cols[0]], cols[0])}
        </div>
      </div>
    );
  }

  // 2. Single-row, multi-metric comparison / overview KPIs
  if (rows.length === 1 && cols.length >= 2) {
    const firstVal = rows[0][cols[0]];
    const firstIsLabel =
      typeof firstVal === 'string' &&
      firstVal.trim() !== '' &&
      !isNumericValue(firstVal) &&
      !/^\d{4}-\d{2}-\d{2}/.test(firstVal);
    const metricCols = firstIsLabel ? cols.slice(1, 7) : cols.slice(0, 6);

    return (
      <div className={`grid gap-3 ${metricCols.length >= 3 ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-2'}`}>
        {metricCols.map((col) => (
          <div
            key={col}
            className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 flex flex-col gap-0.5"
          >
            <span className="text-[11px] font-medium capitalize text-[#64748B] truncate">
              {col.replace(/_/g, ' ')}
            </span>
            <span className="text-lg font-bold text-[#0F172A] tabular-nums truncate">
              {formatCellValue(rows[0][col], col)}
            </span>
            {firstIsLabel && (
              <span className="text-[11px] text-[#0F766E] truncate">
                {formatCellValue(firstVal, cols[0])}
              </span>
            )}
          </div>
        ))}
      </div>
    );
  }

  // 3. Line chart (supports single-series & multi-series via chart.seriesKey)
  if (pin.chart_type === 'line' && xKey && yKey) {
    const { data: lineData, series } = buildDashboardLineData(
      rows,
      xKey,
      yKey,
      chart?.seriesKey
    );
    if (lineData.length > 0) {
      return (
        <div className="h-40 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={lineData}>
              <XAxis dataKey="x" hide />
              <Tooltip
                formatter={(val) => formatIndianNumber(val, yKey)}
                labelStyle={{ fontSize: 11 }}
              />
              {series.length > 1 && (
                <Legend wrapperStyle={{ fontSize: 11, paddingTop: 4 }} />
              )}
              {series.map((s, idx) => (
                <Line
                  key={s}
                  type="monotone"
                  dataKey={s}
                  stroke={SERIES_COLORS[idx % SERIES_COLORS.length]}
                  strokeWidth={2.2}
                  dot={{ r: 2.2, fill: SERIES_COLORS[idx % SERIES_COLORS.length] }}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      );
    }
  }

  // 4. Bar chart -> clean horizontal progress bars (supports primary + optional secondary metric)
  if (pin.chart_type === 'bar' && xKey && yKey) {
    const visibleRows = rows.slice(0, 6);
    const barMax = Math.max(
      1,
      ...visibleRows.map((r) => Math.abs(Number(r[yKey] || 0)))
    );
    const secondaryKey = yKeys.length >= 2 ? yKeys[1] : null;

    return (
      <div className="space-y-2.5">
        {visibleRows.map((r, idx) => {
          const val = Number(r[yKey] || 0);
          const pct = Math.max(6, Math.round((Math.abs(val) / barMax) * 100));
          return (
            <div key={idx} className="flex items-center justify-between gap-3">
              <span className="text-[13px] text-[#0F172A] w-36 truncate shrink-0">
                {formatShortLabel(r[xKey])}
              </span>
              <div className="flex-1 h-2 bg-[#F1F5F9] rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full ${val < 0 ? 'bg-[#DC2626]' : 'bg-[#0D9488]'}`}
                  style={{ width: `${pct}%` }}
                />
              </div>
              <div className="text-right shrink-0 w-24">
                <span className="text-[12px] font-semibold text-[#0F172A] tabular-nums">
                  {formatIndianNumber(val, yKey)}
                </span>
                {secondaryKey && isNumericValue(r[secondaryKey]) && (
                  <div className="text-[10px] text-[#64748B] tabular-nums">
                    {formatIndianNumber(r[secondaryKey], secondaryKey)}
                  </div>
                )}
              </div>
            </div>
          );
        })}
        {rows.length > 6 && (
          <p className="text-[11px] text-[#64748B] pt-0.5">
            Showing top 6 of {rows.length} rows
          </p>
        )}
      </div>
    );
  }

  // 5. Universal compact table fallback (handles any number of rows/columns cleanly)
  const visibleCols = cols.slice(0, 5);
  const visibleRows = rows.slice(0, 5);

  return (
    <div className="space-y-1.5">
      <div className="overflow-x-auto rounded-xl border border-[#E2E8F0]">
        <table className="min-w-full text-xs">
          <thead className="bg-[#F8FAFC]">
            <tr>
              {visibleCols.map((c) => (
                <th
                  key={c}
                  className="px-2.5 py-2 text-left font-semibold capitalize text-[#475569] whitespace-nowrap"
                >
                  {c.replace(/_/g, ' ')}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F1F5F9] tabular-nums">
            {visibleRows.map((r, i) => (
              <tr key={i}>
                {visibleCols.map((c) => (
                  <td key={c} className="px-2.5 py-2 text-[#334155] whitespace-nowrap">
                    {formatCellValue(r[c], c)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {(rows.length > 5 || cols.length > 5) && (
        <p className="text-[11px] text-[#64748B]">
          Showing {visibleRows.length} of {rows.length} rows
          {cols.length > 5 ? ` · ${visibleCols.length} of ${cols.length} columns` : ''}
        </p>
      )}
    </div>
  );
}

export default function DashboardPage() {
  const [pins, setPins] = useState<PinRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  async function loadPins() {
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/pins`);
      const data = await res.json();
      setPins(data.pins || []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadPins();
  }, []);

  async function refreshAll() {
    setRefreshing(true);
    try {
      const res = await fetch(`${API_URL}/api/pins/refresh`, { method: 'POST' });
      const data = await res.json();
      if (Array.isArray(data?.pins)) setPins(data.pins);
    } finally {
      setRefreshing(false);
    }
  }

  async function deletePin(id: number) {
    await fetch(`${API_URL}/api/pins/${id}`, { method: 'DELETE' });
    setPins((prev) => prev.filter((p) => p.id !== id));
  }

  const latestTs = pins.reduce((max, p) => {
    const t = Date.parse(p.last_refreshed_at);
    return Number.isFinite(t) && t > max ? t : max;
  }, 0);
  const latestRefreshed = latestTs > 0 ? new Date(latestTs).toLocaleString() : 'Not yet';

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Stitch Dashboard Header */}
        <header className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#E2E8F0]">
          <div className="space-y-1">
            <h1 className="text-[26px] sm:text-[28px] font-bold tracking-tight text-[#0F172A]">
              Pinned Insights
            </h1>
            <p className="text-[12px] font-medium text-[#64748B] tabular-nums">
              Last refreshed: {latestRefreshed} · {pins.length}{' '}
              {pins.length === 1 ? 'live card' : 'live cards'} · Auto-refreshes daily at 06:00 AM
            </p>
          </div>
          {pins.length > 0 && (
            <button
              type="button"
              onClick={refreshAll}
              disabled={refreshing}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-4 py-2 text-[13px] font-semibold text-[#0F172A] hover:bg-[#F1F5F9] disabled:opacity-50 transition"
            >
              <RefreshCw className={`h-4 w-4 text-[#0F766E] ${refreshing ? 'animate-spin' : ''}`} />
              <span>{refreshing ? 'Refreshing...' : 'Refresh All'}</span>
            </button>
          )}
        </header>

        {loading ? (
          <div className="grid gap-6 lg:grid-cols-2">
            {[1, 2].map((n) => (
              <div
                key={n}
                className="h-48 rounded-2xl border border-[#E2E8F0] bg-white p-6 animate-pulse"
              />
            ))}
          </div>
        ) : pins.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#CBD5E1] bg-white p-10 text-center space-y-2">
            <p className="text-sm font-medium text-[#334155]">
              No pinned insights yet.
            </p>
            <p className="text-xs text-[#64748B]">
              Ask a question on the{' '}
              <Link href="/" className="font-semibold text-[#0F766E] hover:underline">
                Ask
              </Link>{' '}
              screen and click <strong>Pin to Dashboard</strong> to track it here.
            </p>
          </div>
        ) : (
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
            {pins.map((pin) => (
              <article
                key={pin.id}
                className="h-full rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-6 flex flex-col justify-between gap-4 shadow-xs"
              >
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-[#0F766E]">
                        {pin.chart_type} · Pinned Query
                      </span>
                      <h2 className="text-[16px] sm:text-[17px] font-semibold text-[#0F172A] leading-snug">
                        {pin.title}
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => deletePin(pin.id)}
                      aria-label="Unpin insight"
                      title="Unpin"
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#DC2626] transition"
                    >
                      <PinOff className="h-4 w-4" />
                    </button>
                  </div>

                  {renderPinBody(pin)}
                </div>

                <footer className="pt-3 border-t border-[#E2E8F0] flex items-center justify-between gap-2">
                  <span className="text-[12px] text-[#64748B] tabular-nums">
                    Refreshed{' '}
                    {new Date(pin.last_refreshed_at).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                  <Link
                    href="/"
                    className="text-[12px] font-semibold text-[#0F766E] hover:underline"
                  >
                    Open in Ask →
                  </Link>
                </footer>
              </article>
            ))}
          </section>
        )}
      </div>
    </AppShell>
  );
}
