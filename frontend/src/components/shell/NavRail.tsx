import { CloudUpload, Gauge, LogOut, Search } from 'lucide-react';
import type { ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router';

import { GlobalDateRange } from '@/components/GlobalDateRange';
import { cx } from '@/components/ui/cx';
import { useAuth } from '@/features/auth/auth-context';
import { useDueCount } from '@/features/overview/useOverview';
import { ROLE_LABELS } from '@/lib/roleLabels';
import { useIsDesktop, useIsWide } from '@/lib/useMediaQuery';

import { useTabTap } from './useScrollRestoration';
import { HOME_PATH, MORE_PATH, RECORD_PATH, railItems, replaceForm } from './navItems';

const ITEM =
  'relative flex min-h-15 w-full shrink-0 flex-col items-center justify-center gap-1 rounded-pill px-1 py-1.5 text-center text-caption leading-4 font-semibold transition-colors';
const IDLE = 'text-brand-muted hover:bg-white/10 hover:text-on-brand';
const ACTIVE = 'bg-white/15 text-on-brand';

const itemClass = ({ isActive }: { isActive: boolean }) => cx(ITEM, isActive ? ACTIVE : IDLE);

function RecordIcon({ children }: { children: ReactNode }) {
  return <span className="rounded-pill bg-action px-3 py-0.5 text-on-action">{children}</span>;
}

/** Leiste links ab 768 px: am Fenster fest, nur die Mitte scrollt bei niedrigem Fenster. */
export function NavRail({
  onSearch,
  onLogout,
  isOnline,
  pendingCount,
  pendingBadge,
}: {
  onSearch: () => void;
  onLogout: () => void;
  isOnline: boolean;
  pendingCount: number;
  /** Hintergrundklasse der Anzahl, je nach Alter der offenen Einträge. */
  pendingBadge: string;
}) {
  const { me } = useAuth();
  const { pathname } = useLocation();
  const tapTab = useTabTap();
  // Unter 768 px ist die Leiste nur versteckt und soll nichts laden.
  const dueCount = useDueCount(useIsDesktop());
  const isWide = useIsWide();

  return (
    <aside
      data-testid="app-sidebar"
      aria-label="Seitenmenü"
      className="on-brand hidden bg-brand px-1.5 pt-[max(1rem,env(safe-area-inset-top))] pb-3 text-on-brand md:sticky md:top-0 md:flex md:h-dvh md:w-26 md:shrink-0 md:flex-col md:self-start"
    >
      <div className="flex shrink-0 flex-col items-center gap-1 pb-3">
        <Gauge size={30} strokeWidth={2.25} className="text-action" aria-hidden />
        <span className="text-caption font-bold">Zählerstand</span>
        <span data-testid="sidebar-version" className="num text-micro text-brand-muted">
          v{__APP_VERSION__}
        </span>
      </div>

      <GlobalDateRange variant="rail" />

      <nav
        data-testid="sidebar-nav"
        aria-label="Hauptnavigation"
        className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto pt-1"
      >
        {railItems(me, isWide).map(({ to, label, icon: Icon, end }) => {
          const due = to === HOME_PATH ? dueCount : 0;
          return (
            <NavLink
              key={to}
              to={to}
              end={end ?? false}
              onClick={(e) => tapTab(to, e)}
              {...replaceForm(to, pathname)}
              className={itemClass}
              {...(label === 'Abrechnung' ? { 'data-testid': 'sidebar-billing' } : {})}
            >
              {to === RECORD_PATH ? (
                <RecordIcon>
                  <Icon size={22} strokeWidth={2.5} aria-hidden />
                </RecordIcon>
              ) : (
                <Icon size={22} aria-hidden />
              )}
              {label}
              {due > 0 ? (
                <>
                  <span className="sr-only">,</span>{' '}
                  <span className="num absolute top-1 right-3 flex h-5 min-w-5 items-center justify-center rounded-full bg-action px-1 text-micro font-bold text-on-action ring-2 ring-brand">
                    {due}
                  </span>{' '}
                  <span className="sr-only">fällig</span>
                </>
              ) : null}
            </NavLink>
          );
        })}

        <button
          type="button"
          onClick={onSearch}
          data-testid="sidebar-search"
          title="Suchen (⌘K oder Strg+K)"
          className={cx(ITEM, IDLE)}
        >
          <Search size={22} aria-hidden />
          Suchen
        </button>

        {pendingCount > 0 ? (
          <NavLink to="/sync" className={itemClass} data-testid="sidebar-sync">
            <CloudUpload size={22} aria-hidden />
            {/* Weiches Trennzeichen: das Wort ist breiter als die Leiste. */}
            <span>{'Synchroni\u00ADsierung'}</span>
            <span
              className={cx(
                'num absolute top-1 right-3 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-micro font-bold text-white ring-2 ring-brand',
                pendingBadge,
              )}
            >
              {pendingCount}
            </span>
          </NavLink>
        ) : null}
      </nav>

      <div data-testid="sidebar-footer" className="flex shrink-0 flex-col gap-1 pt-2">
        <NavLink
          to={MORE_PATH}
          title={me ? `${me.username} · ${ROLE_LABELS[me.role]}` : undefined}
          data-testid="sidebar-profile"
          className={itemClass}
        >
          <span
            aria-hidden
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/20 text-body-sm font-bold text-on-brand"
          >
            {(me?.username[0] ?? '?').toUpperCase()}
          </span>
          <span className="max-w-full truncate">{me?.username ?? '–'}</span>
          <span className="sr-only">{' – Profil & Einstellungen'}</span>
        </NavLink>
        <button
          type="button"
          onClick={onLogout}
          data-testid="sidebar-logout"
          disabled={!isOnline}
          title={isOnline ? undefined : 'Abmelden ist offline nicht möglich'}
          className={cx(ITEM, IDLE, 'min-h-12 disabled:cursor-not-allowed disabled:opacity-50')}
        >
          <LogOut size={20} aria-hidden />
          Abmelden
        </button>
      </div>
    </aside>
  );
}
