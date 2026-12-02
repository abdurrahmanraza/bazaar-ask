'use client';

import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  Bookmark,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  HelpCircle,
  ShieldAlert,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import { API_URL, AskResponse, formatIndianNumber } from '@/lib/api';

const CHART_COLORS = ['#0d9488', '#2563eb', '#d97706', '#7c3aed'];

interface AnswerCardProps {
  question: string;
  response: AskResponse;
  onSelectOption?: (opt: string) => void;
}

export function AnswerCard({
  question,
  response,
  onSelectOption,
}: AnswerCardProps) {
  const [showSql, setShowSql] = useState(false);
  const [feedback, setFeedback] = useState<'up' | 'down' | null>(null);
  const [pinned, setPinned] = useState(false);
  const [pinning, setPinning] = useState(false);
  const [downloading, setDownloading] = useState(false);

  if (response.status === 'clarify' && response.clarification) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 sm:p-5">
        <div className="flex items-start gap-2.5">
          <HelpCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <div className="space-y-3">
            <p className="text-sm font-medium text-slate-900">
              {response.clarification.question}
            </p>
            <div className="flex flex-wrap gap-2">
              {response.clarification.options.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() =>
                    onSelectOption?.(
                      opt.trim().split(/\s+/).length >= 3 ? opt : `${question} — ${opt}`
                    )
                  }
                  className="rounded-full border border-amber-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-amber-100 transition"
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (response.status === 'unsafe' || response.status === 'out_of_scope' || response.status === 'error') {
    const isUnsafe = response.status === 'unsafe';
    return (
      <div
        className={`rounded-2xl border p-4 sm:p-5 ${
          isUnsafe
            ? 'border-rose-200 bg-rose-50/80'
            : 'border-slate-200 bg-slate-100/80'
        }`}
      >
        <div className="flex items-start gap-2.5">
          {isUnsafe ? (
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
          ) : (
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          )}
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              {isUnsafe
                ? 'Blocked for safety & privacy'
                : response.status === 'out_of_scope'
                  ? 'Outside dataset scope'
                  : 'Could not answer'}
            </p>
            <p className="mt-1 text-sm text-slate-800">
              {response.message || "This data can't answer that question."}
            </p>
          </div>
        </div>
      </div>
    );
  }

  const rows = response.rows || [];
  const columns = response.columns || [];
  const chart = response.chart || { chartType: 'table' };

  async function handleDownloadCsv() {
    if (!response.sql) return;
    setDownloading(true);
    try {
      const res = await fetch(`${API_URL}/api/export-csv`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sql: response.sql }),
      });
      if (!res.ok) return;
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'bazaarask-export.csv';
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setDownloading(false);
    }
  }

  async function handlePin() {
    if (!response.sql || pinned || pinning) return;
    setPinning(true);
    try {
      const res = await fetch(`${API_URL}/api/pins`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: question.slice(0, 120),
          question,
          sql: response.sql,
          chartType: chart.chartType,
          result: { columns, rows: rows.slice(0, 50), chart },
        }),
      });
      if (res.ok) setPinned(true);
    } finally {
      setPinning(false);
    }
  }

  async function handleFeedback(rating: 'up' | 'down') {
    setFeedback(rating);
    if (!response.queryLogId) return;
    await fetch(`${API_URL}/api/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ queryLogId: response.queryLogId, rating }),
    }).catch(() => {});
  }

  // Format UTC timestamps from pg (e.g. 2026-05-31T18:30:00.000Z) in IST (Asia/Kolkata)
  const toIstDate = (val: unknown): string => {
    const raw = String(val ?? '');
    if (/^\d{4}-\d{2}-\d{2}T/.test(raw)) {
      const d = new Date(raw);
      if (!Number.isNaN(d.getTime())) {
        return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
      }
    }
    if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
    return raw;
  };

  // Prepare chart-friendly numeric rows
  const chartData = rows.slice(0, 30).map((r) => {
    const out: Record<string, unknown> = { ...r };
    if (chart.xKey && r[chart.xKey]) {
      out[chart.xKey] = toIstDate(r[chart.xKey]);
    }
    for (const yk of chart.yKeys || []) {
      out[yk] = Number(r[yk]);
    }
    return out;
  });

  // Always sort line charts chronologically left-to-right by xKey
  if (chart.chartType === 'line' && chart.xKey) {
    const xk = chart.xKey;
    chartData.sort((a, b) => String(a[xk] ?? '').localeCompare(String(b[xk] ?? '')));
  }

  // For multi-series line chart (e.g. Pune vs Mumbai by month)
  const pivotedLine = (() => {
    if (chart.chartType !== 'line' || !chart.seriesKey || !chart.xKey || !chart.yKeys?.[0]) {
      return null;
    }
    const yKey = chart.yKeys[0];
    const seriesValues = Array.from(new Set(chartData.map((d) => String(d[chart.seriesKey!]))));
    if (seriesValues.length > 6) return null;

    const byX = new Map<string, Record<string, unknown>>();
    for (const d of chartData) {
      const xVal = String(d[chart.xKey!]);
      const entry = byX.get(xVal) || { [chart.xKey!]: xVal };
      entry[String(d[chart.seriesKey!])] = d[yKey];
      byX.set(xVal, entry);
    }
    return {
      data: Array.from(byX.values()),
      series: seriesValues,
    };
  })();

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="text-base font-semibold text-slate-900">{question}</h3>
        <span className="text-[11px] text-slate-400">
          {(response.latencyMs / 1000).toFixed(1)}s · ${response.costUsd.toFixed(4)}
        </span>
      </div>

      {/* Visualization */}
      {chart.chartType === 'number' && rows[0] && chart.yKeys?.[0] && (
        <div className="rounded-xl bg-teal-50/60 border border-teal-100 p-5 text-center sm:text-left">
          <div className="text-xs font-medium uppercase tracking-wide text-teal-700">
            {chart.yKeys[0].replace(/_/g, ' ')}
          </div>
          <div className="mt-1 text-3xl sm:text-4xl font-bold text-slate-900">
            {formatIndianNumber(rows[0][chart.yKeys[0]], chart.yKeys[0])}
          </div>
        </div>
      )}

      {chart.chartType === 'bar' && chart.xKey && chart.yKeys?.[0] && (
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 16 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis
                dataKey={chart.xKey}
                tick={{ fontSize: 11, fill: '#475569' }}
                interval={0}
                angle={chartData.length > 5 ? -20 : 0}
                textAnchor={chartData.length > 5 ? 'end' : 'middle'}
                height={chartData.length > 5 ? 55 : 30}
              />
              <YAxis tick={{ fontSize: 11, fill: '#475569' }} width={65} />
              <Tooltip
                formatter={(val) =>
                  formatIndianNumber(val, chart.yKeys?.[0] || '')
                }
              />
              <Bar dataKey={chart.yKeys[0]} fill="#0d9488" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      {chart.chartType === 'line' && chart.xKey && chart.yKeys?.[0] && (
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            {pivotedLine ? (
              <LineChart data={pivotedLine.data} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey={chart.xKey} tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis tick={{ fontSize: 11, fill: '#475569' }} width={65} />
                <Tooltip formatter={(val) => formatIndianNumber(val, chart.yKeys?.[0] || '')} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                {pivotedLine.series.map((s, idx) => (
                  <Line
                    key={s}
                    type="monotone"
                    dataKey={s}
                    stroke={CHART_COLORS[idx % CHART_COLORS.length]}
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                ))}
              </LineChart>
            ) : (
              <LineChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey={chart.xKey} tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis tick={{ fontSize: 11, fill: '#475569' }} width={65} />
                <Tooltip formatter={(val) => formatIndianNumber(val, chart.yKeys?.[0] || '')} />
                <Line
                  type="monotone"
                  dataKey={chart.yKeys[0]}
                  stroke="#0d9488"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                />
              </LineChart>
            )}
          </ResponsiveContainer>
        </div>
      )}

      {/* Data Table (always shown for 'table', and compactly below bar/line if <= 10 rows) */}
      {(chart.chartType === 'table' || (rows.length > 0 && rows.length <= 10 && chart.chartType !== 'number')) && (
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="min-w-full divide-y divide-slate-200 text-xs sm:text-sm">
            <thead className="bg-slate-50">
              <tr>
                {columns.map((c) => (
                  <th
                    key={c}
                    className="whitespace-nowrap px-3 py-2 text-left font-semibold text-slate-700"
                  >
                    {c.replace(/_/g, ' ')}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {rows.slice(0, 25).map((row, idx) => (
                <tr key={idx} className="hover:bg-slate-50/70">
                  {columns.map((c) => {
                    const v = row[c];
                    const formatted =
                      typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v)
                        ? toIstDate(v)
                        : Number.isFinite(Number(v)) && v !== null && v !== ''
                          ? formatIndianNumber(v, c)
                          : String(v ?? '');
                    return (
                      <td key={c} className="whitespace-nowrap px-3 py-2 text-slate-700">
                        {formatted}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Grounded Narrative */}
      {response.explanation && (
        <p className="text-sm leading-relaxed text-slate-700 bg-slate-50 rounded-xl p-3.5 border border-slate-100">
          {response.explanation}
        </p>
      )}

      {/* Why View: Root-Cause Evidence */}
      {response.why && (
        <div className="rounded-xl border border-teal-200 bg-teal-50/40 p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wide text-teal-800">
              Root-Cause Evidence ({response.why.period})
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                response.why.pctChange < 0
                  ? 'bg-rose-100 text-rose-700'
                  : 'bg-emerald-100 text-emerald-700'
              }`}
            >
              {response.why.pctChange > 0 ? '+' : ''}
              {response.why.pctChange}% vs prior period
            </span>
          </div>

          {response.why.evidence.length > 0 ? (
            <ul className="space-y-1.5 text-xs sm:text-sm text-slate-700">
              {response.why.evidence.map((ev, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="mt-0.5 rounded bg-white border border-teal-200 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-teal-700 shrink-0">
                    {ev.source.replace('_', ' ')}
                  </span>
                  <span>{ev.summary}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-slate-600">
              No clear cause was found in store events, promotions, returns, or stock-outs.
            </p>
          )}
        </div>
      )}

      {/* Definitions Used */}
      {response.definitionsUsed.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-slate-500 font-medium">Definitions:</span>
          {response.definitionsUsed.map((def) => (
            <span
              key={def}
              className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-700"
            >
              {def}
            </span>
          ))}
        </div>
      )}

      {/* Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowSql((s) => !s)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            {showSql ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            <span>{showSql ? 'Hide SQL' : 'Show SQL'}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadCsv}
            disabled={downloading || !response.sql}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{downloading ? 'Exporting...' : 'CSV'}</span>
          </button>

          <button
            type="button"
            onClick={handlePin}
            disabled={pinned || pinning || !response.sql}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
              pinned
                ? 'border-teal-200 bg-teal-50 text-teal-700'
                : 'border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {pinned ? <Check className="h-3.5 w-3.5" /> : <Bookmark className="h-3.5 w-3.5" />}
            <span>{pinned ? 'Pinned' : 'Pin'}</span>
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="Thumbs up"
            onClick={() => handleFeedback('up')}
            className={`rounded-lg p-1.5 transition ${
              feedback === 'up'
                ? 'bg-emerald-50 text-emerald-700'
                : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'
            }`}
          >
            <ThumbsUp className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="Thumbs down"
            onClick={() => handleFeedback('down')}
            className={`rounded-lg p-1.5 transition ${
              feedback === 'down'
                ? 'bg-rose-50 text-rose-700'
                : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'
            }`}
          >
            <ThumbsDown className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Collapsed SQL Drawer */}
      {showSql && response.sql && (
        <pre className="overflow-x-auto rounded-xl bg-slate-900 p-3.5 text-xs text-slate-100 leading-relaxed">
          <code>{response.sql}</code>
        </pre>
      )}
    </div>
  );
}
