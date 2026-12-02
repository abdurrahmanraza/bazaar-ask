'use client';

import { useEffect, useState } from 'react';
import { Mail, Send } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { API_URL, formatIndianNumber } from '@/lib/api';

interface WeeklyChangeItem {
  entityType: 'Store' | 'Category';
  name: string;
  prevSales: number;
  curSales: number;
  pctChange: number;
  oneLineExplanation: string;
}

interface PreviewResponse {
  currentWeek: string;
  previousWeek: string;
  topChanges: WeeklyChangeItem[];
  html: string;
}

export default function EmailPreviewPage() {
  const [data, setData] = useState<PreviewResponse | null>(null);
  const [testTo, setTestTo] = useState('manager@bazaarplus.local');
  const [sending, setSending] = useState(false);
  const [sendStatus, setSendStatus] = useState<string | null>(null);

  useEffect(() => {
    fetch(`${API_URL}/api/email/preview`)
      .then((r) => r.json())
      .then((d) => setData(d))
      .catch(() => {});
  }, []);

  async function handleSendTest() {
    setSending(true);
    setSendStatus(null);
    try {
      const res = await fetch(`${API_URL}/api/email/send-test`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to: testTo }),
      });
      const result = await res.json();
      setSendStatus(result.info || (result.sent ? 'Test email sent!' : 'Saved sample HTML.'));
    } catch (err) {
      setSendStatus(err instanceof Error ? err.message : 'Failed to send');
    } finally {
      setSending(false);
    }
  }

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-xl font-bold text-slate-900">
                Weekly Insight Email Preview
              </h1>
              <p className="text-xs sm:text-sm text-slate-500">
                Sent automatically every Monday at 08:00 AM to test addresses only.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="email"
                value={testTo}
                onChange={(e) => setTestTo(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm text-slate-800"
                placeholder="test@bazaarplus.local"
              />
              <button
                type="button"
                onClick={handleSendTest}
                disabled={sending || !data}
                className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                <span>{sending ? 'Sending...' : 'Send test'}</span>
              </button>
            </div>
          </div>

          {sendStatus && (
            <div className="rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-2.5 text-xs text-teal-900">
              {sendStatus}
            </div>
          )}

          {!data ? (
            <p className="text-sm text-slate-400">Loading weekly insight preview...</p>
          ) : (
            <div className="space-y-4 pt-2">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Mail className="h-4 w-4 text-teal-600" />
                <span>
                  Comparing <strong>{data.currentWeek}</strong> vs{' '}
                  <strong>{data.previousWeek}</strong>
                </span>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                {data.topChanges.map((item) => (
                  <div
                    key={`${item.entityType}-${item.name}`}
                    className="rounded-xl border border-slate-200 p-4 bg-slate-50/50 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900">
                        {item.name}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                          item.pctChange >= 0
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-rose-100 text-rose-700'
                        }`}
                      >
                        {item.pctChange >= 0 ? '+' : ''}
                        {item.pctChange}%
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">{item.oneLineExplanation}</p>
                    <div className="text-[11px] text-slate-500">
                      {formatIndianNumber(item.prevSales, 'sales')} →{' '}
                      {formatIndianNumber(item.curSales, 'sales')}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
