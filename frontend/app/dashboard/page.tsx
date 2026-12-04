'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
} from 'recharts';
import { Check, ChevronDown, ChevronUp, Pencil, PinOff, RefreshCw, X } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import {
  API_URL,
  ChartDecision,
  formatHumanDate,
  formatHumanRange,
  formatIndianNumber,
  formatPeriodText,
} from '@/lib/api';

interface PinRow {
  id: number;
  title: string;
  question: string;
  chart_type: string;
  last_result?: {
    columns?: string[];
    rows?: Record<string, unknown>[];
    chart?: ChartDecision;
    explanation?: string;
    whySummary?: {
      pctChange: number;
      period: string;
      previousPeriod?: string;
      evidence: { source: string; summary: string }[];
    };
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

function formatRelativeRefresh(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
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

function getPinDeltaPct(pin: PinRow): number | null {
  if (pin.last_result?.whySummary && Number.isFinite(pin.last_result.whySummary.pctChange)) {
    return Number(pin.last_result.whySummary.pctChange.toFixed(1));
  }
  const rows = pin.last_result?.rows || [];
  const cols =
    pin.last_result?.columns && pin.last_result.columns.length > 0
      ? pin.last_result.columns
      : rows[0]
      ? Object.keys(rows[0])
      : [];
  const chart = pin.last_result?.chart;

  if (rows.length === 1 && cols.length >= 2) {
    const explicitPctCol = cols.find((c) => /(pct_change|change_pct|growth_pct)/i.test(c));
    if (explicitPctCol && isNumericValue(rows[0][explicitPctCol])) {
      return Number(Number(rows[0][explicitPctCol]).toFixed(1));
    }
    const prevCol = cols.find((c) => /prev|prior|last_/i.test(c));
    const curCol = cols.find((c) => /cur|current|this_/i.test(c));
    if (prevCol && curCol && isNumericValue(rows[0][prevCol]) && isNumericValue(rows[0][curCol])) {
      const pVal = Number(rows[0][prevCol]);
      const cVal = Number(rows[0][curCol]);
      if (pVal > 0) return Number((((cVal - pVal) / pVal) * 100).toFixed(1));
    }
  }

  if (pin.chart_type === 'line' && !chart?.seriesKey && rows.length >= 2) {
    const xKey = chart?.xKey || cols[0];
    const yKey = chart?.yKeys?.[0] || cols[cols.length - 1];
    if (xKey && yKey) {
      const { data, series } = buildDashboardLineData(rows, xKey, yKey);
      if (series.length === 1 && data.length >= 2) {
        const s0 = Number(data[0][series[0]] || 0);
        const s1 = Number(data[data.length - 1][series[0]] || 0);
        if (s0 > 0) return Number((((s1 - s0) / s0) * 100).toFixed(1));
      }
    }
  }
  return null;
}

function renderPinBody(pin: PinRow, forceTable: boolean) {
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
  if (!forceTable && rows.length === 1 && cols.length === 1) {
    return (
      <div className="rounded-xl bg-[#F0FDFA]/70 border border-[#CCFBF1] px-4 py-4">
        <div className="text-[11px] font-semibold uppercase tracking-wide text-[#0F766E]">
          {cols[0].replace(/_/g, ' ')}
        </div>
        <div className="mt-1.5 text-[30px] sm:text-[34px] font-bold tracking-tight text-[#0F172A] tabular-nums leading-none">
          {formatCellValue(rows[0][cols[0]], cols[0])}
        </div>
      </div>
    );
  }

  // 2. Single-row, multi-metric comparison / overview KPIs
  if (!forceTable && rows.length === 1 && cols.length >= 2) {
    const firstVal = rows[0][cols[0]];
    const firstIsLabel =
      typeof firstVal === 'string' &&
      firstVal.trim() !== '' &&
      !isNumericValue(firstVal) &&
      !/^\d{4}-\d{2}-\d{2}/.test(firstVal);
    const metricCols = firstIsLabel ? cols.slice(1, 7) : cols.slice(0, 6);

    const whySummary = pin.last_result?.whySummary;

    return (
      <div
        className={`grid gap-3 ${
          metricCols.length === 3 ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-2'
        }`}
      >
        {metricCols.map((col) => {
          const isPrevCol = /prev|prior/i.test(col);
          const isCurCol = /cur|current/i.test(col);
          const subLabel =
            isPrevCol && whySummary?.previousPeriod
              ? formatPeriodText(whySummary.previousPeriod)
              : isCurCol && whySummary?.period
                ? formatPeriodText(whySummary.period)
                : firstIsLabel
                  ? formatCellValue(firstVal, cols[0])
                  : null;
          const displayLabel = isPrevCol
            ? 'Prior Period'
            : isCurCol
              ? 'Selected Period'
              : col.replace(/_/g, ' ');

          return (
            <div
              key={col}
              className="rounded-xl border border-[#E2E8F0]/90 bg-[#F8FAFC] px-3.5 py-3 flex flex-col justify-between gap-1"
            >
              <span className="text-[11px] font-medium capitalize text-[#64748B] leading-tight">
                {displayLabel}
              </span>
              <span className="text-[20px] font-bold tracking-tight text-[#0F172A] tabular-nums">
                {formatCellValue(rows[0][col], col)}
              </span>
              {subLabel && (
                <span className="text-[11px] font-medium text-[#0F766E] tabular-nums truncate">
                  {subLabel}
                </span>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  // 3. Line chart (supports single-series & multi-series via chart.seriesKey + date span)
  if (!forceTable && pin.chart_type === 'line' && xKey && yKey) {
    const { data: lineData, series } = buildDashboardLineData(
      rows,
      xKey,
      yKey,
      chart?.seriesKey
    );
    if (lineData.length > 0) {
      const startDate = String(lineData[0].x ?? '');
      const endDate = String(lineData[lineData.length - 1].x ?? '');

      return (
        <div className="rounded-xl border border-[#E2E8F0]/80 bg-[#F8FAFC]/60 p-3 space-y-2">
          <div className="text-[11px] font-medium text-[#64748B] tabular-nums">
            {formatHumanRange(startDate, endDate)}
          </div>
          <div className="h-40 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={lineData}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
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
        </div>
      );
    }
  }

  // 4. Bar chart -> clean horizontal progress bars (supports up to 12 rows)
  if (!forceTable && pin.chart_type === 'bar' && xKey && yKey) {
    const visibleRows = rows.slice(0, 12);
    const barMax = Math.max(
      1,
      ...visibleRows.map((r) => Math.abs(Number(r[yKey] || 0)))
    );
    const secondaryKey = yKeys.length >= 2 ? yKeys[1] : null;

    return (
      <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
        {visibleRows.map((r, idx) => {
          const val = Number(r[yKey] || 0);
          const pct = Math.max(6, Math.round((Math.abs(val) / barMax) * 100));
          const barColor =
            val < 0
              ? 'bg-[#DC2626]'
              : idx < 2
                ? 'bg-[#0D9488]'
                : idx === 2
                  ? 'bg-[#0F766E]'
                  : 'bg-[#334155]';
          return (
            <div key={idx} className="flex items-center justify-between gap-3">
              <span className="text-[13px] text-[#0F172A] w-36 truncate shrink-0">
                {formatShortLabel(r[xKey])}
              </span>
              <div className="flex-1 h-2 bg-[#F1F5F9] rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full ${barColor}`}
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
        {rows.length > 12 && (
          <p className="text-[11px] text-[#64748B] pt-0.5">
            Showing top 12 of {rows.length} rows
          </p>
        )}
      </div>
    );
  }

  // 5. Universal compact scrollable table with smart TOTAL footer
  const visibleCols = cols;
  const visibleRows = rows.slice(0, 20);
  const nonAdditiveRe = /pct|percent|rate|margin|ratio|avg|mean|price|id|year|month|day|date|joined/i;
  const colTotals: Record<string, number | null> = {};
  let hasAnyTotal = false;

  if (rows.length >= 2) {
    visibleCols.forEach((c, idx) => {
      if ((idx === 0 && nonAdditiveRe.test(c)) || nonAdditiveRe.test(c)) {
        colTotals[c] = null;
        return;
      }
      let sum = 0;
      let count = 0;
      let invalid = false;
      for (const r of rows) {
        const v = r[c];
        if (v === null || v === undefined || v === '') continue;
        if (!isNumericValue(v)) {
          invalid = true;
          break;
        }
        sum += Number(v);
        count++;
      }
      if (!invalid && count > 0) {
        colTotals[c] = sum;
        hasAnyTotal = true;
      } else {
        colTotals[c] = null;
      }
    });
  }

  return (
    <div className="space-y-1.5">
      <div className="max-h-64 overflow-auto rounded-xl border border-[#E2E8F0]">
        <table className="min-w-full text-xs">
          <thead className="sticky top-0 bg-[#F8FAFC] z-10">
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
              <tr key={i} className="hover:bg-[#F8FAFC]">
                {visibleCols.map((c) => (
                  <td key={c} className="px-2.5 py-2 text-[#334155] whitespace-nowrap">
                    {formatCellValue(r[c], c)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          {hasAnyTotal && (
            <tfoot className="bg-[#F0FDFA]/70 border-t-2 border-[#CCFBF1] tabular-nums">
              <tr>
                {visibleCols.map((c, idx) => {
                  const totalVal = colTotals[c];
                  if (idx === 0 && totalVal === null) {
                    return (
                      <td
                        key={c}
                        className="px-2.5 py-2 text-[11px] font-bold uppercase tracking-wide text-[#0F766E] whitespace-nowrap"
                      >
                        Total
                      </td>
                    );
                  }
                  return (
                    <td
                      key={c}
                      className="px-2.5 py-2 font-bold text-[#0F172A] whitespace-nowrap"
                    >
                      {totalVal !== null ? formatIndianNumber(totalVal, c) : '—'}
                    </td>
                  );
                })}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {rows.length > 20 && (
        <p className="text-[11px] text-[#64748B]">
          Showing {visibleRows.length} of {rows.length} rows
        </p>
      )}
    </div>
  );
}

export default function DashboardPage() {
  const [pins, setPins] = useState<PinRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [savingTitle, setSavingTitle] = useState(false);
  const [expandedSummaryIds, setExpandedSummaryIds] = useState<Set<number>>(new Set());
  const [tableViewIds, setTableViewIds] = useState<Set<number>>(new Set());

  function toggleTableView(id: number) {
    setTableViewIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSummary(id: number) {
    setExpandedSummaryIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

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

  async function savePinTitle(id: number) {
    const trimmed = editTitle.trim();
    if (!trimmed || savingTitle) return;
    setSavingTitle(true);
    try {
      const res = await fetch(`${API_URL}/api/pins/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: trimmed }),
      });
      if (res.ok) {
        setPins((prev) => prev.map((p) => (p.id === id ? { ...p, title: trimmed } : p)));
        setEditingId(null);
      }
    } finally {
      setSavingTitle(false);
    }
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
            {pins.map((pin) => {
              const deltaPct = getPinDeltaPct(pin);
              return (
              <article
                key={pin.id}
                className="group/card h-full rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-6 flex flex-col justify-between gap-5 shadow-xs hover:border-[#CBD5E1] transition-colors"
              >
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      {editingId === pin.id ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={editTitle}
                            onChange={(e) => setEditTitle(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') savePinTitle(pin.id);
                              if (e.key === 'Escape') setEditingId(null);
                            }}
                            maxLength={120}
                            autoFocus
                            className="w-full rounded-lg border border-[#0F766E] bg-white px-2.5 py-1 text-[15px] font-semibold text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#CCFBF1]"
                          />
                          <button
                            type="button"
                            onClick={() => savePinTitle(pin.id)}
                            disabled={savingTitle}
                            aria-label="Save title"
                            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#0F766E] text-white hover:bg-[#0D9488]"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            aria-label="Cancel rename"
                            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#E2E8F0] text-[#64748B] hover:bg-[#F1F5F9]"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        <h2 className="text-[16px] sm:text-[17px] font-semibold text-[#0F172A] leading-snug">
                          {pin.title}
                        </h2>
                      )}
                    </div>
                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <div className="flex items-center gap-0.5">
                        {(pin.chart_type === 'bar' || pin.chart_type === 'line') &&
                          (pin.last_result?.rows?.length ?? 0) > 1 && (
                            <button
                              type="button"
                              onClick={() => toggleTableView(pin.id)}
                              className="mr-1 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1 text-[11px] font-semibold text-[#475569] hover:text-[#0F766E] transition"
                            >
                              {tableViewIds.has(pin.id) ? 'Chart' : 'Table'}
                            </button>
                          )}
                        {editingId !== pin.id && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(pin.id);
                              setEditTitle(pin.title);
                            }}
                            aria-label="Rename pinned card"
                            title="Rename"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#94A3B8] opacity-60 group-hover/card:opacity-100 hover:bg-[#F1F5F9] hover:text-[#0F766E] transition"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => deletePin(pin.id)}
                          aria-label="Unpin insight"
                          title="Unpin"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#94A3B8] hover:bg-[#FEF2F2] hover:text-[#DC2626] transition"
                        >
                          <PinOff className="h-4 w-4" />
                        </button>
                      </div>
                      {deltaPct !== null && (
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold tabular-nums ${
                            deltaPct >= 0
                              ? 'bg-[#DCFCE7] text-[#15803D]'
                              : 'bg-[#FEE2E2] text-[#DC2626]'
                          }`}
                        >
                          {deltaPct >= 0 ? '▲ +' : '▼ '}
                          {deltaPct}%
                        </span>
                      )}
                    </div>
                  </div>

                  {renderPinBody(pin, tableViewIds.has(pin.id))}

                  {pin.last_result?.whySummary && pin.last_result.whySummary.evidence.length > 0 && (
                    <div className="rounded-xl border border-[#FDE68A] bg-[#FEF3C7]/45 px-3 py-2 text-[12px] text-[#78350F] space-y-1">
                      <div className="font-semibold">
                        Root Cause ({formatPeriodText(pin.last_result.whySummary.period)}):
                      </div>
                      <div className="text-[#475569]">
                        {pin.last_result.whySummary.evidence.map((e) => e.summary).join(' · ')}
                      </div>
                    </div>
                  )}

                  {pin.last_result?.explanation && (
                    <div className="rounded-xl border border-[#CCFBF1] bg-[#F0FDFA]/50 px-3 py-2">
                      <button
                        type="button"
                        onClick={() => toggleSummary(pin.id)}
                        className="flex w-full items-center justify-between gap-2 text-left text-[11.5px] font-semibold text-[#0F766E]"
                      >
                        <span>AI Summary</span>
                        {expandedSummaryIds.has(pin.id) ? (
                          <ChevronUp className="h-3.5 w-3.5 shrink-0" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                        )}
                      </button>
                      {expandedSummaryIds.has(pin.id) && (
                        <p className="mt-1.5 text-[12.5px] leading-relaxed text-[#334155]">
                          {pin.last_result.explanation}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                <footer className="pt-3 border-t border-[#E2E8F0] flex items-center justify-between gap-2">
                  <span className="text-[12px] text-[#64748B] tabular-nums">
                    Refreshed {formatRelativeRefresh(pin.last_refreshed_at)}
                  </span>
                  <Link
                    href="/"
                    className="text-[12px] font-semibold text-[#0F766E] hover:underline"
                  >
                    Open in Ask →
                  </Link>
                </footer>
              </article>
              );
            })}
          </section>
        )}
      </div>
    </AppShell>
  );
}
