/**
 * Rahmen aller Seiten unter `/admin`: ab 768 px links das Untermenü, daneben die Seite.
 * Am Handy gibt es kein Menü; dort führt `/admin` in die Bereiche und „Zurück“ wieder hin.
 */

import { LayoutGrid } from 'lucide-react';
import { NavLink, Outlet } from 'react-router';

import { cx } from '@/components/ui/cx';
import { useAuth } from '@/features/auth/auth-context';

import { groupsFor } from './adminNav';

const subNavLink = ({ isActive }: { isActive: boolean }) =>
  cx(
    'relative flex items-center gap-2.5 rounded-pill px-2.5 py-1.5 text-body-sm tracking-tight transition-colors',
    isActive
      ? 'bg-fill font-semibold text-label'
      : 'font-medium text-secondary hover:bg-fill/60 hover:text-label',
  );

export function AdminLayout() {
  const { me } = useAuth();
  return (
    <div className="min-h-full bg-bg">
      <div className="flex flex-col md:flex-row">
        <nav
          data-testid="admin-sub-sidebar"
          aria-label="Verwaltung"
          className="hidden [scrollbar-width:thin] md:sticky md:top-0 md:block md:h-dvh md:w-52 md:shrink-0 md:space-y-4 md:self-start md:overflow-y-auto md:border-r-hairline md:border-border md:p-4"
        >
          <NavLink to="/admin" end className={subNavLink}>
            <LayoutGrid size={18} aria-hidden className="shrink-0 opacity-70" />
            Alle Bereiche
          </NavLink>
          {groupsFor(me).map(({ label, items }) => (
            <div key={label} role="group" aria-label={label} className="flex flex-col gap-0.5">
              <div aria-hidden className="px-2.5 pb-1 text-caption-bold text-tertiary">
                {label}
              </div>
              {items.map((section) => (
                <NavLink key={section.to} to={section.to} className={subNavLink}>
                  <span aria-hidden className="shrink-0 opacity-70">
                    {section.icon}
                  </span>
                  {section.label}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        <div className="min-w-0 flex-1 space-y-5 p-4 pb-12 md:p-7 md:pb-12">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
