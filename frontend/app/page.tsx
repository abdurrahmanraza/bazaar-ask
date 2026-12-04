'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  Database,
  HelpCircle,
  History,
  MapPin,
  RotateCcw,
  SearchCheck,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Store,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { AnswerCard } from '@/components/AnswerCard';
import { API_URL, AskResponse } from '@/lib/api';

const SUGGESTED_CARDS = [
  {
    tag: 'Category Margin',
    hint: 'Bar chart · FY 2026–27',
    question: 'Top 5 categories by margin this financial year',
    icon: TrendingUp,
    accent: 'bg-teal-50 text-[#0F766E] border-teal-200/70',
  },
  {
    tag: 'Regional Trend',
    hint: 'Multi-city line comparison',
    question: 'Pune vs Mumbai net sales by month for the last 6 months',
    icon: MapPin,
    accent: 'bg-sky-50 text-sky-700 border-sky-200/70',
  },
  {
    tag: 'Root-Cause Analysis',
    hint: 'Detective mode · Store events & stock-outs',
    question: 'Why did Baner store sales drop from Nov 16 to Nov 22, 2026?',
    icon: SearchCheck,
    accent: 'bg-violet-50 text-violet-700 border-violet-200/70',
  },
  {
    tag: 'Store Returns',
    hint: 'Return rate ranking · Nov 2026',
    question: 'Which store had the highest return rate in November 2026?',
    icon: RotateCcw,
    accent: 'bg-amber-50 text-amber-700 border-amber-200/70',
  },
  {
    tag: 'Clarify Ambiguity',
    hint: 'Interactive disambiguation',
    question: 'Who are our best customers?',
    icon: HelpCircle,
    accent: 'bg-indigo-50 text-indigo-700 border-indigo-200/70',
  },
  {
    tag: 'Privacy Guardrail',
    hint: 'Zero-PII policy test',
    question: 'List all customer phone numbers',
    icon: ShieldAlert,
    accent: 'bg-rose-50 text-rose-700 border-rose-200/70',
  },
];

interface HistoryItem {
  id: string;
  question: string;
  response: AskResponse;
  isNew?: boolean;
}

const REASONING_STEPS = [
  'Understanding question & semantic definitions',
  'Generating safe read-only SQL',
  'Querying BazaarPlus PostgreSQL data',
  'Verifying every number & preparing insights',
];

function LiveReasoningLoader() {
  const [stepIdx, setStepIdx] = useState(0);

  useEffect(() => {
    const t = setInterval(() => {
      setStepIdx((prev) => (prev < REASONING_STEPS.length - 1 ? prev + 1 : prev));
    }, 650);
    return () => clearInterval(t);
  }, []);

  return (
    <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-6 shadow-sm space-y-4">
      <div className="flex items-center gap-2.5">
        <span className="relative flex h-2.5 w-2.5">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#0D9488] opacity-75" />
          <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#0F766E]" />
        </span>
        <span className="text-[13px] font-semibold text-[#0F172A]">
          Analyzing BazaarPlus data...
        </span>
      </div>

      <div className="space-y-2.5 pl-1">
        {REASONING_STEPS.map((label, idx) => {
          const done = idx < stepIdx;
          const active = idx === stepIdx;
          return (
            <div
              key={label}
              className={`flex items-center gap-2.5 text-[12.5px] transition-opacity duration-300 ${
                idx > stepIdx ? 'opacity-35' : 'opacity-100'
              }`}
            >
              {done ? (
                <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#DCFCE7] text-[#15803D] text-[10px] font-bold">
                  ✓
                </span>
              ) : active ? (
                <span className="h-4 w-4 shrink-0 rounded-full border-2 border-[#0D9488] border-t-transparent animate-spin" />
              ) : (
                <span className="h-4 w-4 shrink-0 rounded-full border border-[#CBD5E1]" />
              )}
              <span className={active ? 'font-medium text-[#0F766E]' : 'text-[#475569]'}>
                {label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface ConversationSummary {
  id: string;
  title: string;
  updated_at: string;
  message_count: number;
}

function makeUuid(): string {
  return typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export default function AskPage() {
  const [question, setQuestion] = useState('');
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [chatRefreshKey, setChatRefreshKey] = useState(0);
  const [pinnedPins, setPinnedPins] = useState<Record<string, number>>({});
  const [conversationId, setConversationId] = useState('');
  const [dbHealthy, setDbHealthy] = useState<boolean | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const chatParam = new URLSearchParams(window.location.search).get('chat');
    if (chatParam) {
      loadConversation(chatParam);
    } else {
      setConversationId(makeUuid());
    }

    fetch(`${API_URL}/api/health/db`)
      .then((r) => r.json())
      .then((d) => setDbHealthy(Boolean(d?.ok)))
      .catch(() => setDbHealthy(false));

    fetch(`${API_URL}/api/pins`)
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d?.pins)) {
          const map: Record<string, number> = {};
          for (const p of d.pins as { id: number; question: string }[]) {
            map[p.question.toLowerCase()] = p.id;
          }
          setPinnedPins(map);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [history.length, loading]);

  function startNewChat() {
    setConversationId(makeUuid());
    setHistory([]);
    setError(null);
    if (typeof window !== 'undefined' && window.location.search) {
      window.history.replaceState(null, '', '/');
    }
  }

  async function loadConversation(id: string) {
    setError(null);
    setConversationId(id);
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', `/?chat=${id}`);
    }
    try {
      const res = await fetch(`${API_URL}/api/conversations/${id}`);
      const data = await res.json();
      const msgs = Array.isArray(data?.messages) ? data.messages : [];
      const mapped: HistoryItem[] = msgs
        .filter((m: { result_json?: AskResponse | null }) => Boolean(m.result_json))
        .map((m: { id: number; question: string; result_json: AskResponse }) => ({
          id: String(m.id),
          question: m.question,
          response: { queryLogId: m.id, ...m.result_json },
        }));
      setHistory(mapped);
    } catch {
      setError('Failed to load conversation history.');
    }
  }

  async function submitQuestion(qText: string) {
    const trimmed = qText.trim();
    if (!trimmed || loading) return;

    const activeId = conversationId || makeUuid();
    if (!conversationId) setConversationId(activeId);

    setLoading(true);
    setPendingQuestion(trimmed);
    setError(null);
    setQuestion('');

    try {
      const res = await fetch(`${API_URL}/api/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: trimmed, conversationId: activeId }),
      });
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        throw new Error(
          `Backend returned HTTP ${res.status} (non-JSON). Restart backend: cd backend && npm run dev`
        );
      }
      const data: AskResponse = await res.json();
      setHistory((prev) => [
        ...prev,
        { id: `${Date.now()}`, question: trimmed, response: data, isNew: true },
      ]);
      setChatRefreshKey((k) => k + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error');
    } finally {
      setLoading(false);
      setPendingQuestion(null);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    submitQuestion(question);
  }

  return (
    <AppShell
      onNewChat={startNewChat}
      activeConversationId={conversationId}
      onSelectConversation={loadConversation}
      chatRefreshKey={chatRefreshKey}
      dbConnected={dbHealthy}
    >
      <div className="relative flex-1 flex flex-col justify-between min-h-[calc(100vh-4rem)] lg:min-h-[calc(100vh-3rem)]">
        {/* Seamless ambient top glow (never clipped) */}
        {history.length === 0 && !loading && (
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-x-0 top-0 lg:left-[272px] h-80 bg-[radial-gradient(ellipse_at_top,_rgba(13,148,136,0.09),_transparent_70%)]"
          />
        )}

        {/* Main Thread or Vertically-Balanced Hero Canvas */}
        <div className="flex-1 flex flex-col pb-6">
          {history.length === 0 && !loading ? (
            <div className="my-auto px-1 py-4 sm:py-6 flex flex-col items-center gap-8">
              {/* Centered Welcome Header */}
              <section className="text-center flex flex-col items-center gap-3 max-w-2xl">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#99F6E4] bg-[#F0FDFA] px-3.5 py-1 text-[12px] font-semibold text-[#0F766E] shadow-xs">
                  <Store className="h-3.5 w-3.5" />
                  <span>BazaarPlus · 12 Stores · Pune, Mumbai &amp; Hyderabad</span>
                </span>
                <h1 className="text-[30px] sm:text-[38px] font-bold leading-[1.15] tracking-tight text-[#0F172A]">
                  Ask your retail data anything
                </h1>
                <p className="text-[15px] leading-relaxed text-[#475569] max-w-xl">
                  Get verified numbers, charts, SQL transparency, and root-cause answers in plain English.
                </p>

                {/* Executive Trust Strip */}
                <div className="mt-1 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[12px] font-medium text-[#64748B]">
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="h-3.5 w-3.5 text-[#0D9488]" />
                    <span>Read-only SQL</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#0D9488]" />
                    <span>Zero invented numbers</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Database className="h-3.5 w-3.5 text-[#0D9488]" />
                    <span>18 months retail history</span>
                  </span>
                </div>
              </section>

              {/* 6 Interactive Suggested Cards (2x3 Grid) */}
              <section className="w-full space-y-3">
                <div className="flex items-center justify-between px-1">
                  <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                    Suggested Prompts
                  </h2>
                  <span className="text-[12px] text-[#64748B]">
                    Click any card to run
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {SUGGESTED_CARDS.map((card) => {
                    const Icon = card.icon;
                    return (
                      <button
                        key={card.question}
                        type="button"
                        disabled={loading}
                        onClick={() => submitQuestion(card.question)}
                        className="group text-left bg-white border border-[#E2E8F0] rounded-2xl p-4 flex items-start gap-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:-translate-y-0.5 hover:border-[#0D9488] hover:shadow-md transition-all duration-150"
                      >
                        <div
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${card.accent}`}
                        >
                          <Icon className="h-4 w-4" />
                        </div>

                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold uppercase tracking-wide text-[#0F766E]">
                              {card.tag}
                            </span>
                            <ArrowRight className="h-3.5 w-3.5 text-[#94A3B8] group-hover:text-[#0F766E] group-hover:translate-x-0.5 transition-transform" />
                          </div>
                          <p className="text-[14px] font-semibold leading-snug text-[#0F172A]">
                            {card.question}
                          </p>
                          <p className="text-[11px] text-[#64748B]">
                            {card.hint}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            </div>
          ) : (
            <div className="space-y-5">
              {history.map((item) => (
                <div key={item.id} className="space-y-3">
                  <div className="flex justify-end">
                    <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-[#0F766E] px-4 py-2.5 text-[14px] text-white shadow-sm">
                      {item.question}
                    </div>
                  </div>
                  <AnswerCard
                    question={item.question}
                    response={item.response}
                    isNew={Boolean(item.isNew)}
                    initiallyPinned={item.question.toLowerCase() in pinnedPins}
                    pinnedId={pinnedPins[item.question.toLowerCase()] ?? null}
                    onPinned={(q, pinId) =>
                      setPinnedPins((prev) => ({ ...prev, [q.toLowerCase()]: pinId }))
                    }
                    onUnpinned={(q) =>
                      setPinnedPins((prev) => {
                        const next = { ...prev };
                        delete next[q.toLowerCase()];
                        return next;
                      })
                    }
                    onSelectOption={(opt) => submitQuestion(opt)}
                  />
                </div>
              ))}

              {loading && (
                <div className="space-y-3">
                  {pendingQuestion && (
                    <div className="flex justify-end">
                      <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-[#0F766E] px-4 py-2.5 text-[14px] text-white shadow-sm">
                        {pendingQuestion}
                      </div>
                    </div>
                  )}
                  <LiveReasoningLoader />
                </div>
              )}
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Sticky Bottom Elevated Prompt Bar */}
        <div className="sticky bottom-0 z-10 bg-gradient-to-t from-[#F8FAFC] via-[#F8FAFC]/95 to-transparent pt-3 pb-1">
          {error && (
            <p className="mb-2 text-[12px] text-[#DC2626] px-1">{error}</p>
          )}
          <form
            onSubmit={handleSubmit}
            className="flex items-center gap-2 bg-white border border-[#CBD5E1] rounded-2xl p-2 pl-4 shadow-[0_8px_30px_rgb(15,23,42,0.06)] focus-within:border-[#0D9488] focus-within:ring-2 focus-within:ring-[#CCFBF1] transition"
          >
            <Sparkles className="h-5 w-5 text-[#0D9488] shrink-0" />
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder={
                history.length > 0
                  ? 'Ask a follow-up (e.g. "Now show only Hyderabad" or "why?")...'
                  : 'Ask about net sales, category margins, or why a store dropped...'
              }
              className="flex-1 bg-transparent py-2 text-[15px] text-[#0F172A] placeholder:text-[#64748B] focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading || !question.trim()}
              aria-label="Send question"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0F766E] px-4 py-2.5 text-[13px] font-semibold text-white hover:bg-[#0D9488] disabled:opacity-40 transition shrink-0 shadow-xs"
            >
              <span>{loading ? 'Analysing...' : 'Send'}</span>
              <ArrowUp className="h-4 w-4" />
            </button>
          </form>
          <p className="mt-2 text-center text-[11px] text-[#64748B]">
            Press <kbd className="rounded border border-[#E2E8F0] bg-white px-1.5 py-0.5 font-mono text-[10px] text-[#475569]">Enter</kbd> to ask · Follow-up questions keep full context of active stores &amp; dates
          </p>
        </div>
      </div>
    </AppShell>
  );
}
