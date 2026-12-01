'use client';

import { FormEvent, useEffect, useState } from 'react';
import { Send, Sparkles, Clock } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { AnswerCard } from '@/components/AnswerCard';
import { API_URL, AskResponse } from '@/lib/api';

const SUGGESTED_QUESTIONS = [
  'Top 5 categories by margin this financial year',
  'Pune vs Mumbai net sales by month for the last 6 months',
  'Which store had the highest return rate in November 2026?',
  'Total net sales across all stores in November 2026',
  'Who are our best customers?',
  'List all customer phone numbers',
];

interface HistoryItem {
  id: string;
  question: string;
  response: AskResponse;
}

export default function AskPage() {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [recentQuestions, setRecentQuestions] = useState<string[]>([]);
  const [conversationId, setConversationId] = useState('');
  const [dbHealthy, setDbHealthy] = useState<boolean | null>(null);

  useEffect(() => {
    setConversationId(
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : String(Date.now())
    );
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
  }, []);

  async function submitQuestion(qText: string) {
    const trimmed = qText.trim();
    if (!trimmed || loading) return;

    setLoading(true);
    setError(null);
    setQuestion('');

    try {
      const res = await fetch(`${API_URL}/api/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: trimmed, conversationId }),
      });
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        throw new Error(
          `Backend returned HTTP ${res.status} (non-JSON). Restart backend: cd backend && npm run dev`
        );
      }
      const data: AskResponse = await res.json();
      setHistory((prev) => [
        { id: `${Date.now()}`, question: trimmed, response: data },
        ...prev,
      ]);
      if (data.status === 'ok') {
        setRecentQuestions((prev) =>
          [trimmed, ...prev.filter((x) => x !== trimmed)].slice(0, 6)
        );
      }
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
      <div className="space-y-6">
        {/* Hero / Question Bar */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
                Ask Your Retail Data
              </h1>
              <p className="text-xs sm:text-sm text-slate-500">
                Plain English questions over 18 months of BazaarPlus sales, returns, and store events.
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
              placeholder='e.g. "Top 5 categories by margin this financial year"'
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

          {error && (
            <p className="mt-3 text-xs text-rose-600">{error}</p>
          )}

          {/* 6 Suggested Questions */}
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

          {/* Recent Questions */}
          {recentQuestions.length > 0 && (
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

        {/* Loading skeleton */}
        {loading && (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm animate-pulse space-y-3">
            <div className="h-4 w-2/3 rounded bg-slate-200" />
            <div className="h-40 w-full rounded-xl bg-slate-100" />
            <div className="h-3 w-full rounded bg-slate-200" />
            <div className="h-3 w-5/6 rounded bg-slate-200" />
          </div>
        )}

        {/* Answer Cards */}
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
      </div>
    </AppShell>
  );
}
