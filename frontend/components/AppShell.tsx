'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BarChart3,
  HelpCircle,
  LayoutDashboard,
  Mail,
  Menu,
  MessageSquare,
  Plus,
  X,
} from 'lucide-react';

const NAV_ITEMS = [
  { href: '/', label: 'Ask', icon: MessageSquare },
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/email', label: 'Email Preview', icon: Mail },
  { href: '/help', label: 'Help', icon: HelpCircle },
];

interface AppShellProps {
  children: React.ReactNode;
  onNewChat?: () => void;
  sidebarExtra?: React.ReactNode;
  dbConnected?: boolean | null;
}

export function AppShell({
  children,
  onNewChat,
  sidebarExtra,
  dbConnected = true,
}: AppShellProps) {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between p-4">
      <div className="flex flex-col gap-5 min-h-0 flex-1">
        {/* Brand */}
        <div className="flex items-center justify-between gap-2 px-1">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0F766E] text-white shadow-sm">
              <BarChart3 className="h-5 w-5" />
            </div>
            <div className="flex flex-col">
              <span className="text-[17px] font-semibold leading-tight tracking-tight text-[#0F172A]">
                BazaarAsk
              </span>
              <span className="text-[12px] font-medium text-[#64748B]">
                BazaarPlus Analytics
              </span>
            </div>
          </Link>
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            aria-label="Close navigation"
            className="lg:hidden inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#64748B] hover:bg-[#F1F5F9]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* + New Question CTA */}
        {onNewChat ? (
          <button
            type="button"
            onClick={() => {
              onNewChat();
              setDrawerOpen(false);
            }}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#0F766E] px-4 py-2.5 text-[13px] font-semibold text-white hover:opacity-90 transition"
          >
            <Plus className="h-4 w-4" />
            <span>New Question</span>
          </button>
        ) : (
          <Link
            href="/"
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#0F766E] px-4 py-2.5 text-[13px] font-semibold text-white hover:opacity-90 transition"
          >
            <Plus className="h-4 w-4" />
            <span>New Question</span>
          </Link>
        )}

        {/* Primary Navigation */}
        <nav aria-label="Primary Navigation" className="flex flex-col gap-1">
          {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
            const active = pathname === href;
            return (
              <Link
                key={href}
                href={href}
                onClick={() => setDrawerOpen(false)}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-semibold transition ${
                  active
                    ? 'bg-[#CCFBF1] text-[#134E4A]'
                    : 'text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A]'
                }`}
              >
                <Icon className="h-[18px] w-[18px] shrink-0" />
                <span>{label}</span>
              </Link>
            );
          })}
        </nav>

        {/* Optional Chat History slot */}
        {sidebarExtra && (
          <div className="flex flex-col gap-2 pt-3 border-t border-[#E2E8F0] min-h-0 flex-1 overflow-hidden">
            {sidebarExtra}
          </div>
        )}
      </div>

      {/* Sidebar Footer */}
      <div className="pt-4 border-t border-[#E2E8F0] flex items-center justify-between gap-2 px-2">
        <div className="flex items-center gap-2">
          <span
            className={`h-2 w-2 rounded-full shrink-0 ${
              dbConnected === false ? 'bg-[#DC2626]' : 'bg-[#0D9488]'
            }`}
          />
          <span className="text-[12px] font-medium text-[#475569]">
            {dbConnected === false ? 'DB Offline' : '12 Stores Connected'}
          </span>
        </div>
        <span className="text-[12px] font-medium text-[#64748B]">FY 26–27</span>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#F8FAFC] text-[#0F172A]">
      {/* Mobile Header */}
      <header className="lg:hidden sticky top-0 z-30 bg-white border-b border-[#E2E8F0] px-4 py-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open navigation"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#0F172A] hover:bg-[#F1F5F9]"
          >
            <Menu className="h-5 w-5" />
          </button>
          <Link href="/" className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#0F766E] text-white">
              <BarChart3 className="h-4 w-4" />
            </div>
            <span className="text-[15px] font-semibold text-[#0F172A]">BazaarAsk</span>
          </Link>
        </div>

        {onNewChat ? (
          <button
            type="button"
            onClick={onNewChat}
            className="inline-flex items-center gap-1 rounded-lg bg-[#0F766E] px-3 py-1.5 text-[12px] font-semibold text-white"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New</span>
          </button>
        ) : (
          <Link
            href="/"
            className="inline-flex items-center gap-1 rounded-lg bg-[#0F766E] px-3 py-1.5 text-[12px] font-semibold text-white"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New</span>
          </Link>
        )}
      </header>

      {/* Mobile Backdrop */}
      {drawerOpen && (
        <div
          onClick={() => setDrawerOpen(false)}
          className="fixed inset-0 z-40 bg-[#0F172A]/40 lg:hidden"
        />
      )}

      {/* Left Sidebar (Desktop static, Mobile slide-over) */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-[272px] bg-white border-r border-[#E2E8F0] transition-transform duration-200 lg:static lg:translate-x-0 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen ${
          drawerOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {sidebarContent}
      </aside>

      {/* Main Content Canvas */}
      <main className="flex-1 min-w-0 flex flex-col">
        <div className="mx-auto w-full max-w-4xl flex-1 flex flex-col px-4 py-6 lg:px-8">
          {children}
        </div>
      </main>
    </div>
  );
}
