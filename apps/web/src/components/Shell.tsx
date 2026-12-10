import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useEffect } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router';
import { api } from '../api';
import { relTime } from '../format';
import { useI18n } from '../i18n';
import { takeLaunchPath } from '../native';
import type { Health, ReviewInbox } from '../types';

/** Minimal line icons (24×24 strokes) so the navigation reads as an app, not a chat. */
const ICONS = {
  hub: 'M3 11.5 12 4l9 7.5M5 10v10h14V10M10 20v-6h4v6',
  transactions: 'M4 7h16M4 12h16M4 17h10',
  recurring: 'M4 12a8 8 0 0 1 13.7-5.7L20 8M20 4v4h-4M20 12a8 8 0 0 1-13.7 5.7L4 16M4 20v-4h4',
  categories: 'M4 20V10M10 20V4M16 20v-8M22 20H2',
  trends: 'M3 17l6-6 4 4 8-8M15 7h6v6',
  events: 'M20 12V7a2 2 0 0 0-2-2h-3.2a2 2 0 0 1-1.4-.6l-.8-.8A2 2 0 0 0 11.2 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h7M16 16h6M19 13v6',
  chat: 'M21 12a8 8 0 0 1-11.6 7.1L4 21l1.9-5.4A8 8 0 1 1 21 12zM8 12h.01M12 12h.01M16 12h.01',
  alerts: 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0',
  accounts: 'M3 10l9-6 9 6M4 10v10h16V10M9 14v6M15 14v6',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
} as const;

export function Icon({ name, className = 'h-5 w-5' }: { name: keyof typeof ICONS; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}

/**
 * Five tabs (research: 3–5 visible destinations, no "More" tab). Each tab owns related screens, switched at the
 * top of the screen: Categories holds Recurring, Trends holds Events, Accounts holds the stock rules. Chat, alerts
 * and settings live as icons in the header on every screen.
 */
const tabs = [
  { to: '/', key: 'nav_hub', icon: 'hub', also: [] as string[] },
  { to: '/transactions', key: 'nav_transactions', icon: 'transactions', also: [] as string[] },
  { to: '/categories', key: 'nav_categories', icon: 'categories', also: ['/recurring'] },
  { to: '/trends', key: 'nav_trends', icon: 'trends', also: ['/events'] },
  { to: '/accounts', key: 'nav_accounts', icon: 'accounts', also: ['/stock-rules'] },
] as const;

function tabActive(pathname: string, tab: (typeof tabs)[number]): boolean {
  if (tab.to === '/') return pathname === '/';
  return pathname === tab.to || pathname.startsWith(`${tab.to}/`) || tab.also.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/** The newest successful sync across the enabled banks, and the first bank that needs the user. */
function freshness(health: Health | undefined) {
  const enabled = health?.connections.filter((c) => c.enabled) ?? [];
  const newest = enabled.reduce<string | null>((a, c) => (c.lastOkAt && (!a || c.lastOkAt > a) ? c.lastOkAt : a), null);
  const broken = enabled.find((c) => c.lastError && (!c.lastOkAt || (c.lastErrorAt ?? '') > c.lastOkAt));
  return { newest, broken };
}

export function Shell({ children }: { children: ReactNode }) {
  const { t, locale } = useI18n();
  const review = useQuery({ queryKey: ['review'], queryFn: () => api.get<ReviewInbox>('/api/review'), staleTime: 60_000 });
  const health = useQuery({ queryKey: ['health'], queryFn: () => api.get<Health>('/api/health'), refetchInterval: 30_000 });
  const pending = review.data ? review.data.counts.suggestedLinks + review.data.counts.uncategorised + review.data.counts.candidates + review.data.counts.overdue : 0;
  const { newest, broken } = freshness(health.data);
  const location = useLocation();
  const navigate = useNavigate();
  // push alerts (push-alerts.md): a tapped notification opens its page (the alerts list, or a bank's code field)
  useEffect(() => {
    const check = () => void takeLaunchPath().then((p) => p && navigate(p));
    check();
    const onShow = () => document.visibilityState === 'visible' && check();
    document.addEventListener('visibilitychange', onShow);
    return () => document.removeEventListener('visibilitychange', onShow);
  }, [navigate]);
  const iconLink = (to: string, icon: keyof typeof ICONS, label: string, extra?: ReactNode) => (
    <NavLink to={to} aria-label={label} title={label} className={({ isActive }) => `icon-btn ${isActive ? 'text-accent' : ''}`}>
      <Icon name={icon} className="h-5 w-5" />
      {extra}
    </NavLink>
  );
  const sideLink = (to: string, icon: keyof typeof ICONS, label: string, active: boolean, badge?: ReactNode) => (
    <NavLink key={to} to={to} className={`flex items-center gap-3 px-3 py-2 rounded-xl ${active ? 'bg-surface-2 text-text font-medium' : 'text-muted hover:text-text'}`}>
      <Icon name={icon} />
      <span>{label}</span>
      {badge}
    </NavLink>
  );
  return (
    <div className="min-h-full md:flex">
      <aside className="hidden md:flex md:flex-col w-60 shrink-0 border-e border-border p-4 gap-1 sticky top-0 h-screen">
        <div className="flex items-center gap-2 px-2 mb-5">
          <img src="/icon.svg" alt="" className="h-7 w-7 rounded-lg" />
          <span className="font-bold text-lg tracking-tight">finc</span>
        </div>
        {tabs.map((it) =>
          sideLink(it.to, it.icon, t(it.key), tabActive(location.pathname, it), it.to === '/transactions' && pending > 0 ? <span className="chip chip-on ms-auto num">{pending}</span> : undefined),
        )}
        <div className="h-px bg-border my-3 mx-2" />
        {sideLink('/chat', 'chat', t('nav_chat'), location.pathname.startsWith('/chat'))}
        {sideLink('/alerts', 'alerts', t('alerts_page_nav'), location.pathname.startsWith('/alerts'))}
        <div className="mt-auto flex flex-col gap-1">
          {sideLink('/settings', 'settings', t('nav_settings'), location.pathname.startsWith('/settings'))}
          <div className="text-xs text-muted px-3 pt-2">
            {health.data?.vault === 'locked' && <div className="text-warn">{t('vault_locked')}</div>}
            {health.data?.syncRunning && <div className="text-accent">{t('sync_running')}</div>}
            {newest && <div>{t('shell_updated', { when: relTime(newest, locale) })}</div>}
            <div>v{health.data?.version ?? ''}</div>
          </div>
        </div>
      </aside>
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 bg-bg/90 backdrop-blur flex items-center gap-2 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2 max-w-6xl w-full mx-auto">
          <span className="md:hidden font-bold text-xl tracking-tight">finc</span>
          <span className={`text-xs text-muted ms-1 truncate ${broken ? 'hidden md:inline' : ''}`}>
            {health.data?.syncRunning ? <span className="text-accent">{t('sync_running')}</span> : newest ? t('shell_updated', { when: relTime(newest, locale) }) : null}
          </span>
          {broken && (
            <NavLink to="/accounts" className="chip text-warn border-warn/40 shrink-0">
              {t('shell_bank_needs', { bank: broken.displayName })}
            </NavLink>
          )}
          <div className="ms-auto flex gap-1.5 shrink-0">
            {iconLink('/chat', 'chat', t('nav_chat'))}
            {iconLink('/alerts', 'alerts', t('alerts_page_nav'))}
            {iconLink('/settings', 'settings', t('nav_settings'))}
          </div>
        </header>
        <main className="flex-1 min-w-0 px-4 pt-2 pb-28 md:pb-8 max-w-6xl mx-auto w-full">{children}</main>
      </div>
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-surface/95 backdrop-blur border-t border-border grid grid-cols-5 px-1 pt-2 pb-[max(0.6rem,env(safe-area-inset-bottom))]">
        {tabs.map((it) => {
          const on = tabActive(location.pathname, it);
          return (
            <NavLink key={it.to} to={it.to} className={`relative flex flex-col items-center gap-1 py-0.5 text-[11.5px] min-w-0 ${on ? 'text-accent font-semibold' : 'text-muted'}`}>
              <Icon name={it.icon} className="h-6 w-6" />
              <span className="truncate max-w-full">{t(it.key)}</span>
              {it.to === '/transactions' && pending > 0 && <span className="absolute -top-1.5 start-[55%] rounded-full bg-accent text-bg num text-[10.5px] font-bold px-1.5 leading-4">{pending}</span>}
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}
