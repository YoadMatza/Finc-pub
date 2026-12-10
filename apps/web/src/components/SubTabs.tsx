import { NavLink } from 'react-router';
import { type Key, useI18n } from '../i18n';

/** The switch at the top of a tab that owns two screens (Categories + Recurring, Trends + Events). */
const GROUPS = {
  budget: [
    { to: '/categories', key: 'nav_categories' },
    { to: '/recurring', key: 'nav_recurring' },
  ],
  trends: [
    { to: '/trends', key: 'nav_trends' },
    { to: '/events', key: 'nav_events' },
  ],
} as const satisfies Record<string, ReadonlyArray<{ to: string; key: Key }>>;

export function SubTabs({ group }: { group: keyof typeof GROUPS }) {
  const { t } = useI18n();
  return (
    <nav className="seg mb-3 md:max-w-sm">
      {GROUPS[group].map((g) => (
        <NavLink key={g.to} to={g.to} className={({ isActive }) => (isActive ? 'on' : '')}>
          {t(g.key)}
        </NavLink>
      ))}
    </nav>
  );
}
