import { Link, useLocation } from 'react-router';

import { cx } from '@/components/ui/cx';
import { useAuth } from '@/features/auth/auth-context';

import { useTabTap } from './useScrollRestoration';
import { activeTab, MORE_PATH, RECORD_PATH, tabItems } from './navItems';

/** Reiter am unteren Rand (Handy). „Erfassen“ trägt als einziger die gelbe Fläche. */
export function TabBar({
  pendingCount,
  pendingBadge,
}: {
  pendingCount: number;
  /** Hintergrundklasse der Anzahl, je nach Alter der offenen Einträge. */
  pendingBadge: string;
}) {
  const { me } = useAuth();
  const { pathname } = useLocation();
  const tapTab = useTabTap();
  const active = activeTab(pathname, me);

  return (
    <nav
      data-testid="app-tabbar"
      aria-label="Hauptnavigation"
      className="app-tabbar fixed inset-x-0 bottom-0 z-30 flex h-(--app-tabbar) border-t-hairline border-border bg-bg pb-safe-bottom md:hidden"
    >
      {tabItems(me).map(({ to, label, icon: Icon }) => {
        const isRecord = to === RECORD_PATH;
        return (
          <Link
            key={to}
            to={to}
            onClick={(e) => tapTab(to, e)}
            aria-current={active === to ? 'page' : undefined}
            aria-label={isRecord ? 'Neue Erfassung' : undefined}
            className={cx(
              'flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] leading-4 font-semibold tracking-[-0.02em] transition-colors',
              active === to ? 'text-primary-deep' : 'text-tertiary',
            )}
          >
            <span
              className={cx(
                'relative flex h-7 items-center justify-center',
                isRecord && 'w-12 rounded-pill bg-action text-on-action',
              )}
            >
              <Icon size={22} strokeWidth={isRecord ? 2.5 : 2} aria-hidden />
              {to === MORE_PATH && pendingCount > 0 ? (
                <span
                  data-testid="tabbar-sync-badge"
                  className={cx(
                    'num absolute -top-1 -right-3 flex h-4.5 min-w-4.5 items-center justify-center rounded-full px-1 text-[11px] leading-none font-bold text-white',
                    pendingBadge,
                  )}
                >
                  {pendingCount}
                </span>
              ) : null}
            </span>
            <span className="whitespace-nowrap">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
