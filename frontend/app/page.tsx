'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUp,
  History,
  Sparkles,
  Store,
  Trash2,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { AnswerCard } from '@/components/AnswerCard';
import { API_URL, AskResponse } from '@/lib/api';

const SUGGESTED_CARDS = [
  {
    tag: 'Category Margin',
    question: 'Top 5 categories by margin this financial year',
  },
  {
    tag: 'Regional Trend',
    question: 'Pune vs Mumbai net sales by month for the last 6 months',
  },
  {
    tag: 'Root-Cause Analysis',
    question: 'Why did Baner store sales drop from Nov 16 to Nov 22, 2026?',
  },
  {
    tag: 'Store Returns',
    question: 'Which store had the highest return rate in November 2026?',
  },
  {
    tag: 'Clarify Ambiguity',
    question: 'Who are our best customers?',
  },
  {
    tag: 'Privacy Guardrail',
    question: 'List all customer phone numbers',
  },
];

interface HistoryItem {
  id: string;
  question: string;
  response: AskResponse;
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
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [conversationId, setConversationId] = useState('');
  const [dbHealthy, setDbHealthy] = useState<boolean | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  async function refreshConversations() {
    try {
      const res = await fetch(`${API_URL}/api/conversations`);
      const data = await res.json();
      if (Array.isArray(data?.conversations)) {
        setConversations(data.conversations);
      }
    } catch {
      // Non-fatal
    }
  }

  useEffect(() => {
    setConversationId(makeUuid());

    fetch(`${API_URL}/api/health/db`)
      .then((r) => r.json())
      .then((d) => setDbHealthy(Boolean(d?.ok)))
      .catch(() => setDbHealthy(false));

    refreshConversations();
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [history.length, loading]);

  function startNewChat() {
    setConversationId(makeUuid());
    setHistory([]);
    setError(null);
  }

  async function loadConversation(id: string) {
    setError(null);
    setConversationId(id);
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

  async function deleteConversation(id: string) {
    await fetch(`${API_URL}/api/conversations/${id}`, { method: 'DELETE' }).catch(() => {});
    setConversations((prev) => prev.filter((c) => c.id !== id));
    if (conversationId === id) {
      startNewChat();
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
        { id: `${Date.now()}`, question: trimmed, response: data },
      ]);
      refreshConversations();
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

  const sidebarHistory = (
    <>
      <span className="px-2 text-[12px] font-medium uppercase tracking-wider text-[#64748B]">
        Chat History
      </span>
      {conversations.length === 0 ? (
        <p className="px-2 text-[12px] text-[#64748B]">
          No saved chats yet.
        </p>
      ) : (
        <ul className="flex-1 overflow-y-auto space-y-1 pr-1">
          {conversations.map((c) => {
            const active = c.id === conversationId;
            return (
              <li
                key={c.id}
                onClick={() => loadConversation(c.id)}
                className={`group flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-[13px] cursor-pointer transition ${
                  active
                    ? 'bg-[#F0FDFA] text-[#0F766E] font-medium'
                    : 'text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A]'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <History className="h-3.5 w-3.5 shrink-0 text-[#64748B]" />
                  <span className="truncate">{c.title}</span>
                </div>
                <button
                  type="button"
                  aria-label="Delete chat"
                  onClick={(e) => {
                    e.stopPropagation();
                    deleteConversation(c.id);
                  }}
                  className="opacity-50 hover:opacity-100 text-[#64748B] hover:text-[#DC2626] shrink-0"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );

  return (
    <AppShell
      onNewChat={startNewChat}
      sidebarExtra={sidebarHistory}
      dbConnected={dbHealthy}
    >
      <div className="flex-1 flex flex-col justify-between">
        {/* Main Thread or Centered Stitch Welcome */}
        <div className="flex-1 space-y-6 pb-6">
          {history.length === 0 && !loading ? (
            <div className="flex flex-col items-center gap-8 py-4 sm:py-8">
              {/* Centered Welcome Header */}
              <section className="text-center flex flex-col items-center gap-2.5 max-w-2xl">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#CCFBF1] px-3 py-1 text-[12px] font-medium text-[#134E4A]">
                  <Store className="h-3.5 w-3.5" />
                  <span>BazaarPlus · 12 Stores across Pune, Mumbai &amp; Hyderabad</span>
                </span>
                <h1 className="text-[28px] lg:text-[36px] font-bold leading-tight tracking-tight text-[#0F172A]">
                  Ask your retail data anything
                </h1>
                <p className="text-[15px] leading-relaxed text-[#475569]">
                  Query store sales, gross margins, basket metrics, and root-cause drivers in plain English — backed by verified SQL.
                </p>
              </section>

              {/* 6 Clickable Suggested Question Cards (2x3 Grid) */}
              <section className="w-full space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-[12px] font-medium uppercase tracking-wider text-[#64748B]">
                    Suggested Questions
                  </h2>
                  <span className="text-[12px] text-[#64748B]">
                    Click any prompt to run
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {SUGGESTED_CARDS.map((card) => (
                    <button
                      key={card.question}
                      type="button"
                      disabled={loading}
                      onClick={() => submitQuestion(card.question)}
                      className="text-left bg-white border border-[#E2E8F0] rounded-xl p-4 flex flex-col justify-between gap-2 hover:border-[#0D9488] hover:bg-[#F0FDFA]/50 transition"
                    >
                      <div className="flex items-center justify-between gap-2 w-full">
                        <span className="text-[12px] font-semibold text-[#0F766E]">
                          {card.tag}
                        </span>
                        <ArrowRight className="h-4 w-4 text-[#64748B]" />
                      </div>
                      <p className="text-[15px] font-semibold leading-snug text-[#0F172A]">
                        {card.question}
                      </p>
                    </button>
                  ))}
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
                  <div className="rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-sm animate-pulse space-y-3">
                    <div className="h-4 w-2/3 rounded bg-[#E2E8F0]" />
                    <div className="h-40 w-full rounded-xl bg-[#F1F5F9]" />
                    <div className="h-3 w-full rounded bg-[#E2E8F0]" />
                  </div>
                </div>
              )}
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Sticky Bottom Stitch Search/Prompt Bar */}
        <div className="sticky bottom-0 z-10 bg-[#F8FAFC]/95 backdrop-blur pt-2 pb-1">
          {error && (
            <p className="mb-2 text-[12px] text-[#DC2626] px-1">{error}</p>
          )}
          <form
            onSubmit={handleSubmit}
            className="flex items-center gap-2 bg-white border border-[#E2E8F0] rounded-xl p-2 pl-4 shadow-sm focus-within:border-[#0D9488] focus-within:ring-2 focus-within:ring-[#CCFBF1] transition"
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
              className="flex-1 bg-transparent py-1.5 text-[15px] text-[#0F172A] placeholder:text-[#64748B] focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading || !question.trim()}
              aria-label="Send question"
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0F766E] px-4 py-2.5 text-[13px] font-semibold text-white hover:opacity-90 disabled:opacity-40 transition shrink-0"
            >
              <span>{loading ? 'Analysing...' : 'Send'}</span>
              <ArrowUp className="h-4 w-4" />
            </button>
          </form>
          <p className="mt-2 text-center text-[12px] text-[#64748B]">
            Follow-up questions keep full context of active stores, date windows, and BazaarPlus business definitions.
          </p>
        </div>
      </div>
    </AppShell>
  );
}
