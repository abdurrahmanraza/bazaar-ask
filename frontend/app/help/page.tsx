'use client';

import { useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { API_URL } from '@/lib/api';

interface DefinitionsData {
  company: string;
  currency: string;
  businessTerms: Record<string, string>;
  metrics: { key: string; label: string; description: string }[];
}

export default function HelpPage() {
  const [data, setData] = useState<DefinitionsData | null>(null);

  useEffect(() => {
    fetch(`${API_URL}/api/definitions`)
      .then((r) => r.json())
      .then((d) => setData(d))
      .catch(() => {});
  }, []);

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm">
          <h1 className="text-xl font-bold text-slate-900">
            Business Definitions &amp; Rules
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Every query in BazaarAsk uses these approved definitions from our semantic layer.
          </p>

          {!data ? (
            <p className="mt-4 text-sm text-slate-400">Loading definitions...</p>
          ) : (
            <div className="mt-6 space-y-6">
              <div>
                <h2 className="text-sm font-semibold uppercase tracking-wide text-teal-700 mb-3">
                  Core Business Terms
                </h2>
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {Object.entries(data.businessTerms).map(([term, meaning]) => (
                    <div key={term} className="p-3.5 sm:flex sm:gap-4">
                      <div className="w-40 shrink-0 text-sm font-semibold capitalize text-slate-800">
                        {term.replace(/_/g, ' ')}
                      </div>
                      <div className="mt-1 sm:mt-0 text-sm text-slate-600">
                        {meaning}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h2 className="text-sm font-semibold uppercase tracking-wide text-teal-700 mb-3">
                  Approved Metrics
                </h2>
                <div className="grid gap-3 sm:grid-cols-2">
                  {data.metrics.map((m) => (
                    <div
                      key={m.key}
                      className="rounded-xl border border-slate-200 p-4 bg-slate-50/50"
                    >
                      <div className="text-sm font-semibold text-slate-900">
                        {m.label}
                      </div>
                      <p className="mt-1 text-xs text-slate-600">{m.description}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
