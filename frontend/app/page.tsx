'use client';

import { FormEvent, useEffect, useState } from 'react';
import {
  Clock,
  MessageSquare,
  PanelLeft,
  Plus,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { AnswerCard } from '@/components/AnswerCard';
import { API_URL, AskResponse } from '@/lib/api';

const SUGGESTED_QUESTIONS = [
  'Top 5 categories by margin this financial year',
  'Pune vs Mumbai net sales by month for the last 6 months',
  'Which store had the highest return rate in November 2026?',
  'Why did Baner store sales drop from Nov 16 to Nov 22, 2026?',
  'Who are our best customers?',
  'List all customer phone numbers',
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
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [recentQuestions, setRecentQuestions] = useState<string[]>([]);
  const [conversationId, setConversationId] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [dbHealthy, setDbHealthy] = useState<boolean | null>(null);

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

    fetch(`${API_URL}/api/recent`)
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d?.recent)) {
          setRecentQuestions(d.recent.map((r: { question: string }) => r.question));
        }
      })
      .catch(() => {});

    refreshConversations();
  }, []);

  function startNewChat() {
    setConversationId(makeUuid());
    setHistory([]);
    setError(null);
    setSidebarOpen(false);
  }

  async function loadConversation(id: string) {
    setSidebarOpen(false);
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
      if (data.status === 'ok') {
        setRecentQuestions((prev) =>
          [trimmed, ...prev.filter((x) => x !== trimmed)].slice(0, 6)
        );
      }
      refreshConversations();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error');
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    submitQuestion(question);
  }

  return (
    <AppShell>
      <div className="flex flex-col md:flex-row gap-4 items-start">
        {/* Mobile Sidebar Toggle */}
        <div className="flex w-full items-center justify-between md:hidden">
          <button
            type="button"
            onClick={() => setSidebarOpen((s) => !s)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-sm"
          >
            <PanelLeft className="h-4 w-4" />
            <span>Chats ({conversations.length})</span>
          </button>
          <button
            type="button"
            onClick={startNewChat}
            className="inline-flex items-center gap-1 rounded-xl bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New Chat</span>
          </button>
        </div>

        {/* Chat History Sidebar */}
        <aside
          className={`${
            sidebarOpen ? 'block' : 'hidden'
          } md:block w-full md:w-64 shrink-0 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm space-y-3`}
        >
          <button
            type="button"
            onClick={startNewChat}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-teal-600 px-3 py-2 text-xs font-semibold text-white hover:bg-teal-700 transition"
          >
            <Plus className="h-4 w-4" />
            <span>New Chat</span>
          </button>

          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 px-1">
            Chat History
          </div>

          {conversations.length === 0 ? (
            <p className="px-1 text-xs text-slate-400">
              No saved chats yet. Ask a question to start.
            </p>
          ) : (
            <div className="space-y-1 max-h-80 md:max-h-[520px] overflow-y-auto pr-1">
              {conversations.map((c) => {
                const active = c.id === conversationId;
                return (
                  <div
                    key={c.id}
                    className={`group flex items-center justify-between gap-1.5 rounded-xl px-2.5 py-2 text-xs transition cursor-pointer ${
                      active
                        ? 'bg-teal-50 text-teal-800 font-medium'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                    onClick={() => loadConversation(c.id)}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <MessageSquare className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      <span className="truncate">{c.title}</span>
                    </div>
                    <button
                      type="button"
                      aria-label="Delete chat"
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteConversation(c.id);
                      }}
                      className="opacity-60 hover:opacity-100 text-slate-400 hover:text-rose-600 shrink-0"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </aside>

        {/* Main Chat / Ask Area */}
        <div className="flex-1 min-w-0 w-full space-y-5">
          <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
                  Ask Your Retail Data
                </h1>
                <p className="text-xs sm:text-sm text-slate-500">
                  Ask follow-ups like &ldquo;Now show only Pune&rdquo; — context stays active in this chat.
                </p>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
                  dbHealthy === null
                    ? 'bg-slate-100 text-slate-500'
                    : dbHealthy
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-rose-50 text-rose-700'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    dbHealthy === null
                      ? 'bg-slate-400'
                      : dbHealthy
                        ? 'bg-emerald-500'
                        : 'bg-rose-500'
                  }`}
                />
                {dbHealthy === null
                  ? 'Connecting...'
                  : dbHealthy
                    ? 'Connected'
                    : 'DB Offline'}
              </span>
            </div>

            <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder={
                  history.length > 0
                    ? 'Ask a follow-up (e.g. "Now show only Hyderabad")...'
                    : 'e.g. "Top 5 categories by margin this financial year"'
                }
                className="flex-1 rounded-xl border border-slate-300 px-4 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
              />
              <button
                type="submit"
                disabled={loading || !question.trim()}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-teal-600 px-5 py-3 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-50 transition"
              >
                <Send className="h-4 w-4" />
                <span>{loading ? 'Analysing...' : 'Ask'}</span>
              </button>
            </form>

            {error && <p className="mt-3 text-xs text-rose-600">{error}</p>}

            {/* 6 Suggested Questions (shown when starting a fresh chat) */}
            {history.length === 0 && (
              <div className="mt-4">
                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 mb-2">
                  <Sparkles className="h-3.5 w-3.5 text-teal-600" />
                  <span>Suggested questions</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {SUGGESTED_QUESTIONS.map((sq) => (
                    <button
                      key={sq}
                      type="button"
                      disabled={loading}
                      onClick={() => submitQuestion(sq)}
                      className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-700 hover:border-teal-300 hover:bg-teal-50/60 transition text-left"
                    >
                      {sq}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Recent Questions */}
            {history.length === 0 && recentQuestions.length > 0 && (
              <div className="mt-4 pt-3 border-t border-slate-100">
                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 mb-2">
                  <Clock className="h-3.5 w-3.5 text-slate-400" />
                  <span>Recent questions</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {recentQuestions.map((rq) => (
                    <button
                      key={rq}
                      type="button"
                      disabled={loading}
                      onClick={() => submitQuestion(rq)}
                      className="rounded-lg bg-white border border-slate-200 px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-50 transition text-left"
                    >
                      {rq}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Conversation Thread (chronological) */}
          <section className="space-y-4">
            {history.map((item) => (
              <AnswerCard
                key={item.id}
                question={item.question}
                response={item.response}
                onSelectOption={(opt) => submitQuestion(opt)}
              />
            ))}
          </section>

          {/* Loading skeleton at bottom of thread */}
          {loading && (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm animate-pulse space-y-3">
              <div className="h-4 w-2/3 rounded bg-slate-200" />
              <div className="h-40 w-full rounded-xl bg-slate-100" />
              <div className="h-3 w-full rounded bg-slate-200" />
              <div className="h-3 w-5/6 rounded bg-slate-200" />
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
