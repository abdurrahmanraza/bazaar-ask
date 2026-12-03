'use client';

import { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  Mail,
  Send,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import Link from 'next/link';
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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [testTo, setTestTo] = useState('manager@bazaarplus.local');
  const [sending, setSending] = useState(false);
  const [sendStatus, setSendStatus] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    setLoading(true);
    fetch(`${API_URL}/api/email/preview`)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((d) => setData(d))
      .catch((err) =>
        setError(err instanceof Error ? err.message : 'Failed to load email preview')
      )
      .finally(() => setLoading(false));
  }, []);

  async function handleSendTest() {
    if (!testTo.trim() || sending) return;
    setSending(true);
    setSendStatus(null);
    try {
      const res = await fetch(`${API_URL}/api/email/send-test`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to: testTo.trim() }),
      });
      const result = await res.json();
      if (res.ok) {
        setSendStatus({
          ok: true,
          message:
            result.info ||
            (result.sent ? `Test email sent to ${testTo.trim()}` : 'Test email generated.'),
        });
      } else {
        setSendStatus({
          ok: false,
          message: result.error || `Failed to send (HTTP ${res.status})`,
        });
      }
    } catch (err) {
      setSendStatus({
        ok: false,
        message: err instanceof Error ? err.message : 'Failed to send test email',
      });
    } finally {
      setSending(false);
    }
  }

  return (
    <AppShell>
      <div className="mx-auto w-full max-w-5xl space-y-6">
        {/* Page Header + Test Send Bar */}
        <div className="flex flex-col gap-4 border-b border-[#E2E8F0] pb-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-[28px] font-bold tracking-[-0.02em] text-[#0F172A]">
                Weekly Summary Email
              </h1>
              <span className="inline-flex items-center gap-1 rounded-full border border-[#CCFBF1] bg-[#F0FDFA] px-2.5 py-0.5 text-[11px] font-semibold text-[#0F766E]">
                <CalendarClock className="h-3 w-3" />
                Auto-sent Mondays at 08:00 AM
              </span>
            </div>
            <p className="text-[14px] text-[#475569]">
              Every Monday morning, BazaarAsk emails a short digest of the 3 biggest sales
              changes across all 12 stores and 5 categories. You can send a test copy below.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="email"
              value={testTo}
              onChange={(e) => setTestTo(e.target.value)}
              aria-label="Test recipient email address"
              className="w-64 sm:w-72 rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2 text-[13px] text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#CCFBF1]"
              placeholder="manager@bazaarplus.local"
            />
            <button
              type="button"
              onClick={handleSendTest}
              disabled={sending || !data || !testTo.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F766E] px-4 py-2 text-[13px] font-semibold text-white shadow-sm hover:bg-[#0D9488] disabled:opacity-50 transition cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
              <span>{sending ? 'Sending...' : 'Send Test Email'}</span>
            </button>
          </div>
        </div>

        {sendStatus && (
          <div
            className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-[13px] ${
              sendStatus.ok
                ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#14532D]'
                : 'border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]'
            }`}
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{sendStatus.message}</span>
          </div>
        )}

        {loading ? (
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-8 text-center text-[14px] text-[#64748B]">
            Loading weekly summary...
          </div>
        ) : error || !data ? (
          <div className="rounded-2xl border border-[#FECACA] bg-[#FEF2F2] p-6 text-[14px] text-[#991B1B]">
            {error || 'Could not load weekly summary.'}
          </div>
        ) : (
          <>
            {/* Top 3 Highlights */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-[14px] font-semibold text-[#0F172A]">
                    Top 3 Biggest Changes This Week
                  </h2>
                  <p className="text-[12px] text-[#64748B]">
                    Picked automatically from all 12 stores &amp; 5 product categories
                  </p>
                </div>
                <span className="rounded-lg bg-[#F1F5F9] px-2.5 py-1 text-[12px] text-[#475569]">
                  <strong className="font-semibold text-[#0F172A]">{data.currentWeek}</strong> vs{' '}
                  {data.previousWeek}
                </span>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                {data.topChanges.map((item) => {
                  const isPositive = item.pctChange >= 0;
                  return (
                    <div
                      key={`${item.entityType}-${item.name}`}
                      className="flex flex-col justify-between rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-xs space-y-3"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="rounded-md bg-[#F1F5F9] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#475569]">
                            {item.entityType}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] font-bold ${
                              isPositive
                                ? 'bg-[#DCFCE7] text-[#15803D]'
                                : 'bg-[#FEE2E2] text-[#DC2626]'
                            }`}
                          >
                            {isPositive ? (
                              <TrendingUp className="h-3 w-3" />
                            ) : (
                              <TrendingDown className="h-3 w-3" />
                            )}
                            {isPositive ? '+' : ''}
                            {item.pctChange}%
                          </span>
                        </div>

                        <h3 className="text-[16px] font-semibold text-[#0F172A]">{item.name}</h3>
                        <p className="text-[13px] leading-relaxed text-[#475569]">
                          {item.oneLineExplanation}
                        </p>
                      </div>

                      <div className="flex items-center justify-between border-t border-[#F1F5F9] pt-3 text-[12px] tabular-nums">
                        <div className="text-[#64748B]">
                          {formatIndianNumber(item.prevSales, 'sales')}{' '}
                          <span className="mx-1 text-[#94A3B8]">→</span>{' '}
                          <span className="font-semibold text-[#0F172A]">
                            {formatIndianNumber(item.curSales, 'sales')}
                          </span>
                        </div>
                        <Link
                          href="/"
                          className="inline-flex items-center gap-0.5 font-semibold text-[#0F766E] hover:underline"
                        >
                          Ask
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Clean Inbox Preview (no technical HTML source) */}
            <div className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-xs">
              <div className="flex items-center gap-2.5 border-b border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#CCFBF1] text-[#0F766E]">
                  <Mail className="h-4 w-4" />
                </div>
                <div className="text-[12px]">
                  <div className="font-semibold text-[#0F172A]">
                    Inbox Preview · BazaarPlus Weekly Summary ({data.currentWeek})
                  </div>
                  <div className="text-[#64748B]">
                    To: <span className="font-medium text-[#334155]">{testTo.trim() || 'manager@bazaarplus.local'}</span>
                  </div>
                </div>
              </div>

              <iframe
                title="Weekly Summary Email Preview"
                srcDoc={data.html}
                sandbox="allow-popups allow-popups-to-escape-sandbox"
                className="h-[640px] w-full border-0 bg-white"
              />
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
