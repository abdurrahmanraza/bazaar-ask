'use client';

import { useEffect, useState } from 'react';
import { RefreshCw, Trash2 } from 'lucide-react';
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

  return (
    <AppShell>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-xl font-bold text-slate-900">Pinned Dashboard</h1>
            <p className="text-xs sm:text-sm text-slate-500">
              Pinned cards refresh daily at 06:00 AM, or click Refresh Now.
            </p>
          </div>
          {pins.length > 0 && (
            <button
              type="button"
              onClick={refreshAll}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>{refreshing ? 'Refreshing...' : 'Refresh Now'}</span>
            </button>
          )}
        </div>

        {loading ? (
          <p className="text-sm text-slate-400">Loading pinned cards...</p>
        ) : pins.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
            No pinned cards yet. Ask a question and click <strong>Pin</strong> to add it here.
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {pins.map((pin) => {
              const rows = pin.last_result?.rows || [];
              const cols = pin.last_result?.columns || [];
              return (
                <div
                  key={pin.id}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-semibold text-slate-900">{pin.title}</h3>
                      <button
                        type="button"
                        onClick={() => deletePin(pin.id)}
                        className="text-slate-400 hover:text-rose-600"
                        aria-label="Unpin"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>

                    {pin.chart_type === 'number' && rows[0] && cols[0] ? (
                      <div className="rounded-xl bg-teal-50/70 p-3 text-2xl font-bold text-slate-900">
                        {formatIndianNumber(rows[0][cols[0]], cols[0])}
                      </div>
                    ) : rows.length > 0 && cols.length > 0 ? (
                      <div className="overflow-x-auto rounded-lg border border-slate-100">
                        <table className="min-w-full text-xs">
                          <thead className="bg-slate-50">
                            <tr>
                              {cols.slice(0, 3).map((c) => (
                                <th key={c} className="px-2 py-1.5 text-left font-medium text-slate-600">
                                  {c.replace(/_/g, ' ')}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {rows.slice(0, 4).map((r, i) => (
                              <tr key={i}>
                                {cols.slice(0, 3).map((c) => (
                                  <td key={c} className="px-2 py-1 text-slate-700">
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
                      <p className="text-xs text-slate-400">No cached rows</p>
                    )}
                  </div>

                  <div className="text-[11px] text-slate-400 pt-2 border-t border-slate-100">
                    Last refreshed: {new Date(pin.last_refreshed_at).toLocaleString()}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
