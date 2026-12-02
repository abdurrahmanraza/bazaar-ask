'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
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

  const latestRefreshed = pins[0]?.last_refreshed_at
    ? new Date(pins[0].last_refreshed_at).toLocaleString()
    : 'Not yet';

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
              const rows = pin.last_result?.rows || [];
              const cols = pin.last_result?.columns || [];
              const chart = pin.last_result?.chart;
              const xKey = chart?.xKey || cols[0];
              const yKey = chart?.yKeys?.[0] || cols[cols.length - 1];

              // Compute max for horizontal progress bars
              const barMax = Math.max(
                1,
                ...rows.slice(0, 5).map((r) => Math.abs(Number(r[yKey] || 0)))
              );

              // Line chart data sorted chronologically
              const lineData =
                pin.chart_type === 'line' && xKey && yKey
                  ? rows
                      .slice(0, 20)
                      .map((r) => ({
                        x: String(r[xKey] ?? '').slice(0, 10),
                        y: Number(r[yKey] || 0),
                      }))
                      .sort((a, b) => a.x.localeCompare(b.x))
                  : [];

              return (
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

                    {/* Single-row multi-metric comparison (e.g. Prior vs Current period or Overview KPIs) */}
                    {rows.length === 1 && cols.length >= 2 ? (() => {
                      const firstVal = rows[0][cols[0]];
                      const firstIsLabel =
                        typeof firstVal === 'string' &&
                        firstVal.trim() !== '' &&
                        !Number.isFinite(Number(firstVal));
                      const metricCols = firstIsLabel ? cols.slice(1, 5) : cols.slice(0, 4);
                      return (
                        <div className="grid grid-cols-2 gap-3">
                          {metricCols.map((col) => (
                            <div
                              key={col}
                              className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 flex flex-col gap-0.5"
                            >
                              <span className="text-[11px] font-medium capitalize text-[#64748B]">
                                {col.replace(/_/g, ' ')}
                              </span>
                              <span className="text-lg font-bold text-[#0F172A] tabular-nums">
                                {formatIndianNumber(rows[0][col], col)}
                              </span>
                              {firstIsLabel && (
                                <span className="text-[11px] text-[#0F766E] truncate">
                                  {String(firstVal)}
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      );
                    })() : pin.chart_type === 'number' && rows[0] && cols[0] ? (
                      <div className="rounded-xl bg-[#F0FDFA] border border-[#CCFBF1] p-4">
                        <div className="text-[11px] font-semibold uppercase text-[#0F766E]">
                          {cols[0].replace(/_/g, ' ')}
                        </div>
                        <div className="mt-1 text-3xl font-bold text-[#0F172A] tabular-nums">
                          {formatIndianNumber(rows[0][cols[0]], cols[0])}
                        </div>
                      </div>
                    ) : pin.chart_type === 'bar' && rows.length > 0 && xKey && yKey ? (
                      /* Stitch Horizontal Progress Bars */
                      <div className="space-y-2.5">
                        {rows.slice(0, 5).map((r, idx) => {
                          const val = Number(r[yKey] || 0);
                          const pct = Math.max(6, Math.round((Math.abs(val) / barMax) * 100));
                          return (
                            <div key={idx} className="flex items-center justify-between gap-3">
                              <span className="text-[13px] text-[#0F172A] w-36 truncate shrink-0">
                                {String(r[xKey] ?? '')}
                              </span>
                              <div className="flex-1 h-2 bg-[#F1F5F9] rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-[#0D9488] rounded-full"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                              <span className="text-[12px] font-semibold text-[#0F172A] tabular-nums w-20 text-right shrink-0">
                                {formatIndianNumber(val, yKey)}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    ) : pin.chart_type === 'line' && lineData.length > 0 ? (
                      /* Mini Trend Sparkline */
                      <div className="h-32 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <LineChart data={lineData}>
                            <XAxis dataKey="x" hide />
                            <Tooltip
                              formatter={(val) => formatIndianNumber(val, yKey)}
                              labelStyle={{ fontSize: 11 }}
                            />
                            <Line
                              type="monotone"
                              dataKey="y"
                              stroke="#0D9488"
                              strokeWidth={2.5}
                              dot={{ r: 2.5, fill: '#0D9488' }}
                            />
                          </LineChart>
                        </ResponsiveContainer>
                      </div>
                    ) : rows.length > 0 && cols.length > 0 ? (
                      <div className="overflow-x-auto rounded-xl border border-[#E2E8F0]">
                        <table className="min-w-full text-xs">
                          <thead className="bg-[#F8FAFC]">
                            <tr>
                              {cols.slice(0, 3).map((c) => (
                                <th key={c} className="px-2.5 py-1.5 text-left font-semibold capitalize text-[#475569]">
                                  {c.replace(/_/g, ' ')}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#F1F5F9] tabular-nums">
                            {rows.slice(0, 4).map((r, i) => (
                              <tr key={i}>
                                {cols.slice(0, 3).map((c) => (
                                  <td key={c} className="px-2.5 py-1.5 text-[#334155]">
                                    {Number.isFinite(Number(r[c])) && r[c] !== null && r[c] !== ''
                                      ? formatIndianNumber(r[c], c)
                                      : String(r[c] ?? '')}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <p className="text-xs text-[#64748B]">No cached rows yet — click Refresh All.</p>
                    )}
                  </div>

                  <footer className="pt-3 border-t border-[#E2E8F0] flex items-center justify-between gap-2">
                    <span className="text-[12px] text-[#64748B] tabular-nums">
                      Refreshed {new Date(pin.last_refreshed_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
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
