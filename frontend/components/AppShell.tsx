'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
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
];

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

interface ConversationSummary {
  id: string;
  title: string;
  updated_at: string;
  message_count: number;
}

function SidebarChatHistory({
  activeConversationId,
  onSelectConversation,
  onNewChat,
  refreshKey,
}: {
  activeConversationId?: string | null;
  onSelectConversation?: (id: string) => void;
  onNewChat?: () => void;
  refreshKey?: number;
}) {
  const [conversations, setConversations] = React.useState<ConversationSummary[]>([]);
  const [loading, setLoading] = React.useState(true);

  const fetchConversations = React.useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/api/conversations`);
      if (!res.ok) return;
      const data = await res.json();
      setConversations(Array.isArray(data.conversations) ? data.conversations : []);
    } catch {
      // ignore network errors silently in sidebar
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    fetchConversations();
  }, [fetchConversations, refreshKey]);

  const handleDelete = async (e: React.MouseEvent, id: string) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      const res = await fetch(`${API_BASE}/api/conversations/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setConversations((prev) => prev.filter((c) => c.id !== id));
        if (id === activeConversationId && onNewChat) {
          onNewChat();
        }
      }
    } catch {
      // ignore
    }
  };

  return (
    <div className="flex flex-col gap-1.5 min-h-0 flex-1 overflow-hidden">
      <div className="px-2 flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
          Recent Chats
        </span>
        {conversations.length > 0 && (
          <span className="text-[11px] text-[#94A3B8]">{conversations.length}</span>
        )}
      </div>
      <div className="flex-1 overflow-y-auto flex flex-col gap-0.5 pr-1">
        {loading && conversations.length === 0 ? (
          <p className="px-2 py-2 text-[12px] text-[#94A3B8]">Loading chats...</p>
        ) : conversations.length === 0 ? (
          <p className="px-2 py-2 text-[12px] text-[#94A3B8]">No recent chats yet</p>
        ) : (
          conversations.map((c) => {
            const isActive = c.id === activeConversationId;
            const itemClasses = `group flex items-center justify-between gap-2 w-full px-2.5 py-2 rounded-lg text-left transition-colors ${
              isActive
                ? 'bg-[#CCFBF1]/70 text-[#134E4A] font-medium'
                : 'text-[#334155] hover:bg-[#F1F5F9]'
            }`;
            const content = (
              <>
                <span className="truncate text-[13px] leading-snug">{c.title || 'Untitled chat'}</span>
                <span
                  role="button"
                  tabIndex={0}
                  aria-label={`Delete chat ${c.title || ''}`}
                  onClick={(e) => handleDelete(e, c.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      handleDelete(e as unknown as React.MouseEvent, c.id);
                    }
                  }}
                  className="opacity-0 group-hover:opacity-100 shrink-0 p-0.5 rounded text-[#94A3B8] hover:text-[#DC2626] hover:bg-[#FEE2E2]/60 transition-opacity"
                >
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M3 6h18M8 6V4h8v2m-9 0v14a2 2 0 002 2h6a2 2 0 002-2V6" />
                  </svg>
                </span>
              </>
            );

            if (onSelectConversation) {
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onSelectConversation(c.id)}
                  className={itemClasses}
                >
                  {content}
                </button>
              );
            }

            return (
              <Link key={c.id} href={`/?chat=${c.id}`} className={itemClasses}>
                {content}
              </Link>
            );
          })
        )}
      </div>
    </div>
  );
}

interface AppShellProps {
  children: React.ReactNode;
  onNewChat?: () => void;
  sidebarExtra?: React.ReactNode;
  dbConnected?: boolean | null;
  activeConversationId?: string | null;
  onSelectConversation?: (id: string) => void;
  chatRefreshKey?: number;
}

export function AppShell({
  children,
  onNewChat,
  sidebarExtra,
  dbConnected = true,
  activeConversationId,
  onSelectConversation,
  chatRefreshKey,
}: AppShellProps) {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between p-4">
      <div className="flex flex-col gap-5 min-h-0 flex-1">
        {/* Brand */}
        <div className="flex items-center justify-between gap-2 px-1">
          <Link href="/" className="flex items-center gap-2.5">
            <img
              src="/logo-icon.svg"
              alt="BazaarAsk logo"
              className="h-9 w-9 shrink-0 object-contain"
            />
            <div className="flex flex-col">
              <span className="text-[17px] font-bold leading-tight tracking-tight text-[#0F172A]">
                Bazaar<span className="text-[#0F766E]">Ask</span>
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

        {/* Chat History (always visible across all tabs) */}
        <div className="flex flex-col gap-2 pt-3 border-t border-[#E2E8F0] min-h-0 flex-1 overflow-hidden">
          {sidebarExtra || (
            <SidebarChatHistory
              activeConversationId={activeConversationId}
              onSelectConversation={onSelectConversation}
              onNewChat={onNewChat}
              refreshKey={chatRefreshKey}
            />
          )}
        </div>
      </div>

      {/* Sidebar Footer: Help + Role Indicator */}
      <div className="pt-3 border-t border-[#E2E8F0] flex flex-col gap-2">
        <Link
          href="/help"
          className={`flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] font-medium transition-colors ${
            pathname === '/help'
              ? 'bg-[#CCFBF1] text-[#134E4A]'
              : 'text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A]'
          }`}
        >
          <HelpCircle className="w-4 h-4" />
          <span>Help &amp; Definitions</span>
        </Link>

        <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-full bg-[#0F766E] text-white text-[12px] font-semibold flex items-center justify-center shrink-0">
              RM
            </div>
            <div className="flex flex-col min-w-0">
              <span className="text-[13px] font-semibold text-[#0F172A] truncate leading-tight">
                Retail Manager
              </span>
              <span className="flex items-center gap-1.5 text-[11px] text-[#64748B] truncate">
                <span
                  className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                    dbConnected === false ? 'bg-[#DC2626]' : 'bg-[#0D9488]'
                  }`}
                />
                <span className="truncate">
                  {dbConnected === false ? 'DB Offline' : 'BazaarPlus · 12 Stores'}
                </span>
              </span>
            </div>
          </div>
          <span className="text-[11px] font-medium text-[#64748B] bg-white border border-[#E2E8F0] px-1.5 py-0.5 rounded shrink-0">
            FY 26–27
          </span>
        </div>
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
            <img
              src="/logo-icon.svg"
              alt="BazaarAsk logo"
              className="h-7 w-7 shrink-0 object-contain"
            />
            <span className="text-[15px] font-bold text-[#0F172A]">
              Bazaar<span className="text-[#0F766E]">Ask</span>
            </span>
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
        <div className="mx-auto w-full max-w-6xl flex-1 flex flex-col px-4 sm:px-6 lg:px-10 py-6">
          {children}
        </div>
      </main>
    </div>
  );
}
