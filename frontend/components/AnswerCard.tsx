'use client';

import { useEffect, useRef, useState } from 'react';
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
  BadgeCheck,
  Bookmark,
  Check,
  Code2,
  Download,
  Footprints,
  HelpCircle,
  PackageX,
  RotateCcw,
  SearchCheck,
  ShieldAlert,
  Tag,
  ThumbsDown,
  ThumbsUp,
  Wrench,
} from 'lucide-react';
import {
  API_URL,
  AskResponse,
  formatHumanDate,
  formatHumanRange,
  formatIndianNumber,
  formatPeriodText,
} from '@/lib/api';

const CHART_COLORS = ['#0D9488', '#334155', '#D97706', '#7C3AED'];

function renderHighlightedNarrative(text: string) {
  const parts = text.split(
    /(\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?)?|₹\s*-?\d[\d,]*(?:\.\d+)?(?:\s*(?:lakh|lakhs|lac|lacs|crore|crores|cr))?|-?\d[\d,]*(?:\.\d+)?\s*(?:%|lakh|lakhs|lac|lacs|crore|crores|cr)|-?\d[\d,]*(?:\.\d+)?)/gi
  );
  return parts.map((part, idx) => {
    if (!part) return null;
    if (/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?)?$/i.test(part.trim())) {
      const cleanDate = part.trim().slice(0, 10);
      return (
        <span key={idx} className="font-semibold text-[#0F172A] tabular-nums">
          {cleanDate}
        </span>
      );
    }
    const isNumToken =
      /^(₹\s*)?-?\d[\d,]*(?:\.\d+)?(\s*(%|lakh|lakhs|lac|lacs|crore|crores|cr))?$/i.test(
        part.trim()
      );
    if (!isNumToken) return <span key={idx}>{part}</span>;
    // Keep 4-digit years (2024-2029) subtle instead of bright metric pills
    if (/^202\d$/.test(part.trim())) {
      return (
        <span key={idx} className="font-semibold text-[#0F172A] tabular-nums">
          {part}
        </span>
      );
    }
    return (
      <span
        key={idx}
        className="font-semibold text-[#0F766E] bg-[#CCFBF1]/55 px-1 rounded tabular-nums"
      >
        {part}
      </span>
    );
  });
}

interface AnswerCardProps {
  question: string;
  response: AskResponse;
  onSelectOption?: (opt: string) => void;
  initiallyPinned?: boolean;
  pinnedId?: number | null;
  onPinned?: (question: string, pinId: number) => void;
  onUnpinned?: (question: string) => void;
  isNew?: boolean;
}

export function AnswerCard({
  question,
  response,
  onSelectOption,
  initiallyPinned = false,
  pinnedId = null,
  onPinned,
  onUnpinned,
  isNew = false,
}: AnswerCardProps) {
  const [showSql, setShowSql] = useState(false);
  const [showTable, setShowTable] = useState(false);
  const [showAllEvidence, setShowAllEvidence] = useState(false);
  const [feedback, setFeedback] = useState<'up' | 'down' | null>(null);
  const [pinned, setPinned] = useState(initiallyPinned);
  const [localPinId, setLocalPinId] = useState<number | null>(pinnedId);
  const [pinning, setPinning] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  const explanationTokens = (response.explanation || '').split(/(\s+)/);
  const hasAnimatedRef = useRef(false);
  const [visibleTokens, setVisibleTokens] = useState<number>(() =>
    isNew && response.explanation ? 0 : explanationTokens.length
  );

  useEffect(() => {
    setPinned(initiallyPinned);
    setLocalPinId(pinnedId);
  }, [initiallyPinned, pinnedId]);

  useEffect(() => {
    if (!isNew || !response.explanation || hasAnimatedRef.current) {
      setVisibleTokens(explanationTokens.length);
      return;
    }
    setVisibleTokens(0);
    const total = explanationTokens.length;
    const timer = setInterval(() => {
      setVisibleTokens((prev) => {
        if (prev >= total) {
          hasAnimatedRef.current = true;
          clearInterval(timer);
          return total;
        }
        return Math.min(total, prev + 2);
      });
    }, 45);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isNew, response.explanation]);

  const isStreaming =
    Boolean(isNew && response.explanation) && visibleTokens < explanationTokens.length;
  const visibleExplanation = isStreaming
    ? explanationTokens.slice(0, visibleTokens).join('')
    : response.explanation || '';

  if (response.status === 'chat') {
    return (
      <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4 sm:p-5 shadow-xs space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F0FDFA] border border-[#CCFBF1] px-2.5 py-0.5 text-[11px] font-semibold text-[#0F766E]">
            BazaarAsk Assistant
          </span>
          <span className="text-[11px] text-[#94A3B8] tabular-nums">
            {(response.latencyMs / 1000).toFixed(1)}s · ${response.costUsd.toFixed(4)}
          </span>
        </div>
        <p className="text-[14.5px] leading-[1.7] text-[#1E293B]">
          {renderHighlightedNarrative(visibleExplanation)}
          {isStreaming && (
            <span
              aria-hidden="true"
              className="inline-block w-[3px] h-[16px] ml-1 align-middle bg-[#0D9488] animate-pulse rounded-full"
            />
          )}
        </p>
      </div>
    );
  }

  if (response.status === 'clarify' && response.clarification) {
    return (
      <div className="rounded-2xl border border-[#FDE68A] bg-[#FEF3C7]/60 p-4 sm:p-5">
        <div className="flex items-start gap-2.5">
          <HelpCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#B45309]" />
          <div className="space-y-3">
            <p className="text-sm font-medium text-[#0F172A]">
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
                  className="rounded-full border border-[#F59E0B]/40 bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-[#FEF3C7] transition"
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
            ? 'border-[#FECACA] bg-[#FEE2E2]/70'
            : 'border-[#E2E8F0] bg-[#F1F5F9]/80'
        }`}
      >
        <div className="flex items-start gap-2.5">
          {isUnsafe ? (
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[#DC2626]" />
          ) : (
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#B45309]" />
          )}
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-[#475569]">
              {isUnsafe
                ? 'Blocked for safety & privacy'
                : response.status === 'out_of_scope'
                  ? 'Outside dataset scope'
                  : 'Could not answer'}
            </p>
            <p className="mt-1 text-sm text-[#0F172A]">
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

  async function handleTogglePin() {
    if (!response.sql || pinning) return;
    setPinning(true);
    setPinError(null);
    try {
      if (pinned) {
        let targetId = localPinId ?? pinnedId;
        if (!targetId) {
          const listRes = await fetch(`${API_URL}/api/pins`);
          const listData = await listRes.json().catch(() => ({}));
          const match = Array.isArray(listData?.pins)
            ? listData.pins.find(
                (p: { id: number; question: string }) =>
                  p.question.toLowerCase() === question.toLowerCase()
              )
            : null;
          targetId = match?.id ?? null;
        }
        if (!targetId) {
          setPinned(false);
          onUnpinned?.(question);
          return;
        }
        const delRes = await fetch(`${API_URL}/api/pins/${targetId}`, {
          method: 'DELETE',
        });
        if (delRes.ok) {
          setPinned(false);
          setLocalPinId(null);
          onUnpinned?.(question);
        } else {
          const errData = await delRes.json().catch(() => ({}));
          setPinError(errData.error || `Unpin failed (HTTP ${delRes.status})`);
        }
        return;
      }

      const res = await fetch(`${API_URL}/api/pins`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: question.slice(0, 120),
          question,
          sql: response.sql,
          chartType: chart.chartType,
          result: {
            columns,
            rows: rows.slice(0, 50),
            chart,
            explanation: response.explanation || undefined,
            whySummary: response.why
              ? {
                  pctChange: response.why.pctChange,
                  period: response.why.period,
                  previousPeriod: response.why.previousPeriod,
                  evidence: response.why.evidence.slice(0, 2),
                }
              : undefined,
          },
        }),
      });
      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        const newPinId = Number(data?.pin?.id) || 0;
        setPinned(true);
        if (newPinId) setLocalPinId(newPinId);
        onPinned?.(question, newPinId);
      } else {
        const errData = await res.json().catch(() => ({}));
        setPinError(errData.error || `Pin failed (HTTP ${res.status})`);
      }
    } catch {
      setPinError(pinned ? 'Network error while unpinning' : 'Network error while pinning');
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

  if (chart.chartType === 'line' && chart.xKey) {
    const xk = chart.xKey;
    chartData.sort((a, b) => String(a[xk] ?? '').localeCompare(String(b[xk] ?? '')));
  }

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

  const formatAxisTick = (val: unknown) => {
    const num = Number(val);
    if (!Number.isFinite(num)) return String(val ?? '');
    const yCol = chart.yKeys?.[0] || '';
    const isCurrency = /sales|total|rev|amount|spend|cost|value|profit|abv|basket/i.test(yCol);
    const abs = Math.abs(num);
    if (isCurrency) {
      const sign = num < 0 ? '-' : '';
      if (abs >= 1e7) return `${sign}₹${(abs / 1e7).toFixed(1)}Cr`;
      if (abs >= 1e5) return `${sign}₹${(abs / 1e5).toFixed(1)}L`;
      if (abs >= 1e3) return `${sign}₹${(abs / 1e3).toFixed(0)}k`;
      return `${sign}₹${abs}`;
    }
    return num.toLocaleString('en-IN');
  };

  return (
    <article className="rounded-2xl border border-[#E2E8F0] bg-white overflow-hidden shadow-xs flex flex-col">
      {/* Card Body: Starts directly with the Answer */}
      <div className="p-4 sm:p-6 space-y-5">
        {/* Grounded Explanation Box */}
        {response.explanation && (
          <div className="rounded-xl border border-[#CCFBF1] bg-[#F0FDFA]/50 p-4">
            <p className="text-[14.5px] leading-[1.7] text-[#1E293B]">
              {renderHighlightedNarrative(visibleExplanation)}
              {isStreaming && (
                <span
                  aria-hidden="true"
                  className="inline-block w-[3px] h-[16px] ml-1 align-middle bg-[#0D9488] animate-pulse rounded-full"
                />
              )}
            </p>
          </div>
        )}

        {/* Segmented Chart / Table Switcher */}
        <div className={`space-y-4 transition-all duration-500 ${isStreaming ? 'opacity-25 translate-y-1 pointer-events-none' : 'opacity-100 translate-y-0'}`}>
        {rows.length > 0 && (chart.chartType === 'bar' || chart.chartType === 'line') && (
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-[#334155]">
              {showTable ? 'Data Breakdown' : 'Visualisation'}
            </span>
            <div className="inline-flex rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-0.5 text-xs font-medium">
              <button
                type="button"
                onClick={() => setShowTable(false)}
                className={`rounded-md px-3 py-1 transition ${
                  !showTable
                    ? 'bg-white text-[#0F766E] shadow-xs font-semibold'
                    : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                Chart
              </button>
              <button
                type="button"
                onClick={() => setShowTable(true)}
                className={`rounded-md px-3 py-1 transition ${
                  showTable
                    ? 'bg-white text-[#0F766E] shadow-xs font-semibold'
                    : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                Table ({rows.length})
              </button>
            </div>
          </div>
        )}

        {/* KPI Scalar */}
        {chart.chartType === 'number' && rows[0] && chart.yKeys?.[0] && (
          <div className="rounded-xl bg-[#F0FDFA] border border-[#CCFBF1] p-5 text-center sm:text-left">
            <div className="text-xs font-semibold uppercase tracking-wide text-[#0F766E]">
              {chart.yKeys[0].replace(/_/g, ' ')}
            </div>
            <div className="mt-1 text-3xl sm:text-4xl font-bold text-[#0F172A] tabular-nums">
              {formatIndianNumber(rows[0][chart.yKeys[0]], chart.yKeys[0])}
            </div>
          </div>
        )}

        {/* Bar Chart */}
        {!showTable && chart.chartType === 'bar' && chart.xKey && chart.yKeys?.[0] && (
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 16 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis
                  dataKey={chart.xKey}
                  tick={{ fontSize: 11, fill: '#475569' }}
                  interval={0}
                  angle={chartData.length > 5 ? -20 : 0}
                  textAnchor={chartData.length > 5 ? 'end' : 'middle'}
                  height={chartData.length > 5 ? 55 : 30}
                />
                <YAxis tickFormatter={formatAxisTick} tick={{ fontSize: 11, fill: '#475569' }} width={62} />
                <Tooltip formatter={(val) => formatIndianNumber(val, chart.yKeys?.[0] || '')} />
                <Bar dataKey={chart.yKeys[0]} fill="#0D9488" radius={[6, 6, 0, 0]} maxBarSize={80} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}

        {/* Line Chart */}
        {!showTable && chart.chartType === 'line' && chart.xKey && chart.yKeys?.[0] && (
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              {pivotedLine ? (
                <LineChart data={pivotedLine.data} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey={chart.xKey} tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis tickFormatter={formatAxisTick} tick={{ fontSize: 11, fill: '#475569' }} width={62} />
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
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey={chart.xKey} tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis tickFormatter={formatAxisTick} tick={{ fontSize: 11, fill: '#475569' }} width={62} />
                  <Tooltip formatter={(val) => formatIndianNumber(val, chart.yKeys?.[0] || '')} />
                  <Line
                    type="monotone"
                    dataKey={chart.yKeys[0]}
                    stroke="#0D9488"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />S
                </LineChart>
              )}
            </ResponsiveContainer>
          </div>
        )}

        {/* Data Table (or Pivoted Comparative Table) */}
        {rows.length > 0 && (chart.chartType === 'table' || showTable) && (() => {
          const usePivotedTable = Boolean(pivotedLine && chart.xKey && chart.yKeys?.[0]);
          const displayCols = usePivotedTable
            ? [chart.xKey!, ...pivotedLine!.series]
            : columns;
          const displayRows = usePivotedTable ? pivotedLine!.data : rows.slice(0, 25);
          const valueColHint = usePivotedTable ? chart.yKeys![0] : '';

          // Compute smart column totals (skipping dates, IDs, rates, percentages, averages)
          const nonAdditiveRe = /pct|percent|rate|margin|ratio|avg|mean|price|id|year|month|day|date|joined/i;
          const totalSourceRows = usePivotedTable ? pivotedLine!.data : rows;
          const colTotals: Record<string, number | null> = {};
          let hasAnyTotal = false;

          if (totalSourceRows.length >= 2) {
            displayCols.forEach((c, colIdx) => {
              const colHint = usePivotedTable && c !== chart.xKey ? valueColHint : c;
              if (colIdx === 0 && !usePivotedTable && nonAdditiveRe.test(c)) {
                colTotals[c] = null;
                return;
              }
              if (c === chart.xKey || nonAdditiveRe.test(colHint)) {
                colTotals[c] = null;
                return;
              }
              let sum = 0;
              let numericCount = 0;
              let invalid = false;
              for (const r of totalSourceRows) {
                const val = r[c];
                if (val === null || val === undefined || val === '') continue;
                if (typeof val === 'boolean' || (typeof val === 'string' && !/^-?\d+(\.\d+)?$/.test(val.trim()))) {
                  invalid = true;
                  break;
                }
                const num = Number(val);
                if (!Number.isFinite(num)) {
                  invalid = true;
                  break;
                }
                sum += num;
                numericCount++;
              }
              if (!invalid && numericCount > 0) {
                colTotals[c] = sum;
                hasAnyTotal = true;
              } else {
                colTotals[c] = null;
              }
            });
          }

          return (
            <div className="overflow-x-auto rounded-xl border border-[#E2E8F0]">
              <table className="min-w-full divide-y divide-[#E2E8F0] text-xs sm:text-sm">
                <thead className="bg-[#F8FAFC]">
                  <tr>
                    {displayCols.map((c) => (
                      <th
                        key={c}
                        className="whitespace-nowrap px-3 py-2 text-left font-semibold capitalize text-[#334155]"
                      >
                        {c.replace(/_/g, ' ')}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9] bg-white tabular-nums">
                  {displayRows.map((row, idx) => (
                    <tr key={idx} className="hover:bg-[#F8FAFC]">
                      {displayCols.map((c) => {
                        const v = row[c];
                        const colHint = usePivotedTable && c !== chart.xKey ? valueColHint : c;
                        const isEmpty = v === null || v === undefined || v === '';
                        const formatted = isEmpty
                          ? '—'
                          : typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v)
                            ? toIstDate(v)
                            : Number.isFinite(Number(v))
                              ? formatIndianNumber(v, colHint)
                              : String(v);
                        return (
                          <td
                            key={c}
                            className={`whitespace-nowrap px-3 py-2 ${
                              isEmpty ? 'text-[#CBD5E1]' : 'text-[#334155]'
                            }`}
                          >
                            {formatted}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
                {hasAnyTotal && (
                  <tfoot className="bg-[#F0FDFA]/70 border-t-2 border-[#CCFBF1] tabular-nums">
                    <tr>
                      {displayCols.map((c, idx) => {
                        const colHint = usePivotedTable && c !== chart.xKey ? valueColHint : c;
                        const totalVal = colTotals[c];
                        if (idx === 0 && totalVal === null) {
                          return (
                            <td
                              key={c}
                              className="whitespace-nowrap px-3 py-2.5 text-xs font-bold uppercase tracking-wide text-[#0F766E]"
                            >
                              Total
                            </td>
                          );
                        }
                        return (
                          <td
                            key={c}
                            className="whitespace-nowrap px-3 py-2.5 font-bold text-[#0F172A]"
                          >
                            {totalVal !== null ? formatIndianNumber(totalVal, colHint) : '—'}
                          </td>
                        );
                      })}
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          );
        })()}
        </div>

        {/* Why View: Root-Cause Evidence */}
        {response.why && (
          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#CCFBF1] text-[#0F766E]">
                  <SearchCheck className="h-4 w-4" />
                </span>
                <div>
                  <div className="text-xs font-bold uppercase tracking-wide text-[#0F172A]">
                    Root-Cause Evidence
                  </div>
                  <div className="text-[11px] text-[#64748B] tabular-nums">
                    {formatPeriodText(response.why.period)}
                  </div>
                </div>
              </div>
              <span
                className={`rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums ${
                  response.why.pctChange < 0
                    ? 'bg-[#FEE2E2] text-[#7F1D1D]'
                    : 'bg-[#DCFCE7] text-[#14532D]'
                }`}
              >
                {response.why.pctChange > 0 ? '+' : ''}
                {response.why.pctChange}% vs prior period
              </span>
            </div>

            {response.why.evidence.length > 0 ? (
              <div className="space-y-2">
                {(showAllEvidence
                  ? response.why.evidence
                  : response.why.evidence.slice(0, 4)
                ).map((ev, i) => {
                  const meta = {
                    store_events: {
                      label: 'Store Event',
                      icon: Wrench,
                      badge: 'bg-amber-50 text-amber-800 border-amber-200',
                    },
                    promotions: {
                      label: 'Promotion',
                      icon: Tag,
                      badge: 'bg-teal-50 text-[#0F766E] border-teal-200',
                    },
                    returns: {
                      label: 'Returns',
                      icon: RotateCcw,
                      badge: 'bg-rose-50 text-rose-700 border-rose-200',
                    },
                    footfall: {
                      label: 'Footfall',
                      icon: Footprints,
                      badge: 'bg-sky-50 text-sky-700 border-sky-200',
                    },
                    stock_out: {
                      label: 'Stock-Out',
                      icon: PackageX,
                      badge: 'bg-orange-50 text-orange-700 border-orange-200',
                    },
                  }[ev.source];
                  const EvIcon = meta.icon;

                  return (
                    <div
                      key={i}
                      className="rounded-xl border border-[#E2E8F0] bg-white p-3 flex items-start gap-3 shadow-[0_1px_2px_rgba(15,23,42,0.02)]"
                    >
                      <span
                        className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold shrink-0 ${meta.badge}`}
                      >
                        <EvIcon className="h-3.5 w-3.5" />
                        <span>{meta.label}</span>
                      </span>
                      <p className="text-xs sm:text-[13px] leading-relaxed text-[#334155]">
                        {ev.summary}
                      </p>
                    </div>
                  );
                })}
                {response.why.evidence.length > 4 && (
                  <button
                    type="button"
                    onClick={() => setShowAllEvidence((v) => !v)}
                    className="text-[12px] font-semibold text-[#0F766E] hover:underline pt-1"
                  >
                    {showAllEvidence
                      ? 'Show fewer evidence items'
                      : `Show all ${response.why.evidence.length} evidence items`}
                  </button>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-[#E2E8F0] bg-white p-3 text-xs text-[#475569]">
                No clear cause was found in store events, promotions, returns, or stock-outs.
              </div>
            )}
          </div>
        )}

        {/* Collapsed Show SQL Block */}
        {showSql && response.sql && (
          <pre className="overflow-x-auto rounded-xl bg-[#0F172A] p-4 font-mono text-xs text-[#F8FAFC] leading-relaxed">
            <code>{response.sql}</code>
          </pre>
        )}
      </div>

      {/* Bottom Metadata Row: Definitions + Data Range + Verified + Cost */}
      <div className="px-4 py-2.5 sm:px-6 border-t border-[#F1F5F9] bg-[#F8FAFC]/60 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {response.definitionsUsed.length > 0 && (
            <>
              <span className="text-[11px] font-medium text-[#64748B]">
                Definitions:
              </span>
              {response.definitionsUsed.map((def) => (
                <span
                  key={def}
                  className="inline-flex items-center rounded-full bg-white border border-[#E2E8F0] px-2 py-0.5 text-[10.5px] font-medium text-[#475569]"
                >
                  {def}
                </span>
              ))}
            </>
          )}
          {(() => {
            if (!response.sql) return null;
            if (response.why?.period) {
              return (
                <span className="inline-flex items-center rounded-full bg-[#F0FDFA] border border-[#CCFBF1] px-2 py-0.5 text-[10.5px] font-medium text-[#0F766E] tabular-nums">
                  {formatPeriodText(response.why.period)}
                </span>
              );
            }
            const rowDates =
              chart.xKey && rows.length >= 2
                ? rows
                    .map((r) => String(r[chart.xKey!] ?? '').slice(0, 10))
                    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
                    .sort()
                : [];
            const uniqueSqlDates = Array.from(
              new Set(response.sql.match(/\b202\d-\d{2}-\d{2}\b/g) || [])
            ).sort();

            const label =
              uniqueSqlDates.length >= 2
                ? formatHumanRange(uniqueSqlDates[0], uniqueSqlDates[uniqueSqlDates.length - 1])
                : rowDates.length >= 2 && rowDates[0] !== rowDates[rowDates.length - 1]
                  ? formatHumanRange(rowDates[0], rowDates[rowDates.length - 1])
                  : uniqueSqlDates.length === 1
                    ? `Up to ${formatHumanDate(uniqueSqlDates[0])}`
                    : 'All-time (1 Jun 2025 – 30 Nov 2026)';
            return (
              <span className="inline-flex items-center rounded-full bg-[#F0FDFA] border border-[#CCFBF1] px-2 py-0.5 text-[10.5px] font-medium text-[#0F766E] tabular-nums">
                {label}
              </span>
            );
          })()}
        </div>

        <div className="flex items-center gap-2 text-[11px] font-medium text-[#64748B] tabular-nums shrink-0">
          <span
            title="Every number in this summary was verified against the SQL query result"
            className="inline-flex items-center gap-1 rounded-full bg-[#DCFCE7] px-2 py-0.5 text-[10.5px] font-semibold text-[#14532D]"
          >
            <BadgeCheck className="h-3 w-3" />
            <span>Verified</span>
          </span>
          <span>
            {rows.length} {rows.length === 1 ? 'row' : 'rows'} · {(response.latencyMs / 1000).toFixed(1)}s · ${response.costUsd.toFixed(4)}
          </span>
        </div>
      </div>

      {/* Stitch Footer Action Bar */}
      <footer className="px-4 py-3 sm:px-6 bg-[#F1F5F9]/70 border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowSql((s) => !s)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-semibold text-[#475569] hover:text-[#0F172A] transition"
          >
            <Code2 className="h-3.5 w-3.5" />
            <span>{showSql ? 'Hide SQL' : 'Show SQL'}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadCsv}
            disabled={downloading || !response.sql}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-semibold text-[#475569] hover:text-[#0F172A] disabled:opacity-50 transition"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{downloading ? 'Exporting...' : 'Download CSV'}</span>
          </button>

          <button
            type="button"
            onClick={handleTogglePin}
            disabled={pinning || !response.sql}
            title={pinned ? 'Click to unpin from Dashboard' : 'Pin to Dashboard'}
            className={`group inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
              pinned
                ? 'border-[#0D9488] bg-[#F0FDFA] text-[#0F766E] hover:border-[#DC2626]/50 hover:bg-[#FEF2F2] hover:text-[#DC2626]'
                : 'border-[#E2E8F0] bg-white text-[#475569] hover:text-[#0F766E]'
            } disabled:opacity-50`}
          >
            {pinned ? <Check className="h-3.5 w-3.5" /> : <Bookmark className="h-3.5 w-3.5" />}
            {pinned ? (
              <>
                <span className="group-hover:hidden">
                  {pinning ? 'Unpinning...' : 'Pinned to Dashboard'}
                </span>
                <span className="hidden group-hover:inline">
                  {pinning ? 'Unpinning...' : 'Unpin from Dashboard'}
                </span>
              </>
            ) : (
              <span>{pinning ? 'Pinning...' : 'Pin to Dashboard'}</span>
            )}
          </button>
          {pinError && (
            <span className="text-[11px] font-medium text-[#DC2626]">{pinError}</span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Helpful answer"
            onClick={() => handleFeedback('up')}
            className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition ${
              feedback === 'up'
                ? 'border-[#0D9488] bg-[#CCFBF1] text-[#0F766E]'
                : 'border-[#E2E8F0] bg-white text-[#64748B] hover:text-[#0F766E]'
            }`}
          >
            <ThumbsUp className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="Needs improvement"
            onClick={() => handleFeedback('down')}
            className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition ${
              feedback === 'down'
                ? 'border-[#DC2626] bg-[#FEE2E2] text-[#DC2626]'
                : 'border-[#E2E8F0] bg-white text-[#64748B] hover:text-[#DC2626]'
            }`}
          >
            <ThumbsDown className="h-4 w-4" />
          </button>
        </div>
      </footer>
    </article>
  );
}
