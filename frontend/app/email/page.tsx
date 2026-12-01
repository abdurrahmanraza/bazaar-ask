'use client';

import { AppShell } from '@/components/AppShell';

export default function EmailPreviewPage() {
  return (
    <AppShell>
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-xl font-bold text-slate-900">
          Weekly Insight Email Preview
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Monday Top-3 changes email preview &amp; Mailpit test sender will be wired in Level 7.
        </p>
      </div>
    </AppShell>
  );
}
