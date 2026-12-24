/**
 * Haupt-Layout der App im Liquid-Glass-Stil.
 *
 * Mobile (<= md): kompakter Header oben mit Logo-Lockup + Bottom-Tab-Bar
 * unten (Glasflächen, 4 Tabs: Dashboard / Erfassen-CTA / Erfassungen / Mehr).
 * Desktop (>= md): 240-px-Sidebar links, am Viewport fixiert (sticky, volle
 * Fensterhöhe). Drei Zonen: fester Kopf (Logo + Version, Suche, Datum),
 * Navigation (scrollt nur bei sehr niedrigem Fenster in sich) und fester
 * Fuß mit Profil + Abmelden — beides bleibt beim Scrollen der Seite sichtbar.
 *
 * Die Admin-Sektion enthält nur einen Eintrag "Verwaltung" auf den Hub
 * (/admin); die acht Sub-Bereiche werden im AdminLayout selber per
 * Sub-Sidebar bzw. Tab-Strip angezeigt.
 */

import { useState, type ReactNode } from 'react';
import {
  BarChart3,
  ClipboardList,
  CloudUpload,
  Gauge,
  LayoutDashboard,
  LogOut,
  MoreHorizontal,
  PencilLine,
  Plus,
  Search,
  Settings,
} from 'lucide-react';
import { NavLink, useLocation, useNavigate } from 'react-router';

import { GlobalSearchSheet } from '@/features/_shell/GlobalSearchSheet';
import { sectionsFor } from '@/features/admin/adminNav';
import { useAuth } from '@/features/auth/auth-context';
import { canRecord } from '@/lib/permissions';
import { useOnlineStatus } from '@/features/offline/offline-context';
import { pendingAgeLevel, pendingBadgeClass } from '@/lib/offline/pendingAge';
import { ROLE_LABELS } from '@/lib/roleLabels';
import { countOpen } from '@/lib/offline/outbox';
import { GlobalDateRange } from './GlobalDateRange';
import { OfflineBanner } from './OfflineBanner';
import { cx } from './ui/cx';

// Datums-relevante Routen: nur hier zeigt der mobile Header die Datums-Leiste
// (auf Erfassen-Formular/Mehr/Admin wäre sie nutzlos und nähme Platz).
const DATE_ROUTES = ['/', '/erfassungen', '/auswertungen'];

interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
  end?: boolean;
  adminOnly?: boolean;
  recordOnly?: boolean;
}

const PRIMARY_NAV: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: <LayoutDashboard size={18} />, end: true },
  { to: '/erfassen', label: 'Erfassen', icon: <PencilLine size={18} />, recordOnly: true },
  { to: '/erfassungen', label: 'Erfassungen', icon: <ClipboardList size={18} /> },
  { to: '/auswertungen', label: 'Auswertungen', icon: <BarChart3 size={18} /> },
];

// /mehr (Profil, 2FA, Theme, Logout): auf Mobile der "Mehr"-Tab in der
// Tab-Bar, auf Desktop die Profilzeile im festen Sidebar-Fuß.

// Top-Level-Admin-Eintrag: nur ein Link auf den Hub. Die sieben Sub-Bereiche
// (Messstellen, Standorte, Benutzer, QR-Codes, Audit, System, Sessions)
// leben im AdminLayout selbst — Sub-Sidebar (Desktop) bzw. horizontaler
// Tab-Strip (Mobile).
const ADMIN_NAV: NavItem[] = [{ to: '/admin', label: 'Verwaltung', icon: <Settings size={18} /> }];

function LogoLockup({ size = 'md', versionTestId }: { size?: 'sm' | 'md'; versionTestId: string }) {
  const square = size === 'sm' ? 'h-7 w-7' : 'h-8 w-8';
  return (
    <div className="flex items-center gap-2.5" data-testid="logo-lockup">
      <div
        className={cx(
          'flex shrink-0 items-center justify-center rounded-[9px] text-white shadow-glow-primary bg-gradient-primary',
          square,
        )}
      >
        <Gauge size={size === 'sm' ? 16 : 18} strokeWidth={2.5} aria-hidden />
      </div>
      <div className="min-w-0">
        <div className="text-headline leading-tight tracking-tight text-label">Zählerstand</div>
        <div
          data-testid={versionTestId}
          className="text-micro leading-tight tracking-tight text-tertiary"
        >
          v{__APP_VERSION__}
        </div>
      </div>
    </div>
  );
}

function Avatar({ name, role }: { name: string; role: string }) {
  const initial = (name[0] ?? '?').toUpperCase();
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2.5">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-body-sm font-bold text-white bg-gradient-primary">
        {initial}
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-body-sm font-semibold text-label">{name}</div>
        <div className="truncate text-caption text-tertiary">{role}</div>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { me, logout } = useAuth();
  const { isOnline, pendingCount, oldestPendingAt } = useOnlineStatus();
  // Badge färbt sich, wenn Einträge zu lange liegen (iOS-Eviction-Risiko).
  const pendingBadge = pendingBadgeClass(pendingAgeLevel(oldestPendingAt));
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const isAdmin = me?.role === 'admin';
  // Nicht-Admins mit dem Merkmal „Abrechnung“: direkter Einstieg ins Abrechnungsmodul.
  // Admins erreichen es ueber „Verwaltung“.
  const billingSections = isAdmin ? [] : sectionsFor(me);
  const mayRecord = canRecord(me);
  const primaryNav = PRIMARY_NAV.filter((n) => !n.recordOnly || mayRecord);
  const [searchOpen, setSearchOpen] = useState(false);
  const showMobileDateBar = DATE_ROUTES.includes(pathname);

  async function handleLogout() {
    // Nicht synchronisierte Erfassungen würden beim Logout-Purge verworfen.
    const open = me ? await countOpen(me.id).catch(() => 0) : 0;
    if (
      open > 0 &&
      !window.confirm(
        `${open === 1 ? 'Eine nicht synchronisierte Erfassung' : `${open} nicht synchronisierte Erfassungen`} — trotzdem abmelden und verwerfen?`,
      )
    ) {
      return;
    }
    await logout();
    void navigate('/login', { replace: true });
  }

  const sidebarLink = ({ isActive }: { isActive: boolean }) =>
    cx(
      'relative flex items-center gap-2.5 rounded-pill px-2.5 py-2 text-body-sm tracking-tight transition-colors',
      isActive
        ? 'bg-fill font-semibold text-label'
        : 'font-medium text-secondary hover:bg-fill/60 hover:text-label',
    );

  const renderActiveRail = ({ isActive }: { isActive: boolean }) =>
    isActive ? (
      <span
        aria-hidden
        className="absolute top-2 bottom-2 -left-1.5 w-[3px] rounded-full bg-primary"
      />
    ) : null;

  const tabBarLink = ({ isActive }: { isActive: boolean }) =>
    cx(
      'flex flex-col items-center gap-1 px-1 pt-2 pb-1.5 text-[10px] font-medium tracking-tight transition-colors',
      isActive ? 'text-primary' : 'text-tertiary',
    );

  return (
    <div className="flex min-h-full w-full min-w-0 flex-col md:flex-row">
      {/* ============ Sidebar (Desktop) ============ */}
      <aside
        data-testid="app-sidebar"
        className={cx(
          'hidden md:flex md:w-60 md:shrink-0 md:flex-col',
          // Am Viewport fixiert: bleibt stehen, während die Seite scrollt.
          'md:sticky md:top-0 md:h-dvh md:self-start',
          'md:border-r-hairline md:border-border md:bg-surface md:glass',
          'md:px-3 md:pt-5 md:pt-safe-top md:pb-3',
        )}
      >
        <div className="px-2 pb-4">
          <LogoLockup versionTestId="sidebar-version" />
        </div>

        {/* Such-Button im Sidebar-Header — vor dem ersten Nav-Eintrag, damit
            er prominent ist, ohne sich als Nav-Item zu tarnen. */}
        <button
          type="button"
          onClick={() => setSearchOpen(true)}
          data-testid="sidebar-search"
          aria-label="Suche öffnen"
          className="mb-2 flex shrink-0 items-center gap-2.5 rounded-pill border-hairline border-border bg-fill/50 px-2.5 py-2 text-body-sm font-medium text-secondary transition-colors hover:bg-fill hover:text-label"
        >
          <Search size={18} className="shrink-0 opacity-70" />
          Suchen
        </button>

        {/* Globaler Datumsbereich — direkt unter „Suchen", immer sichtbar. */}
        <div className="mb-3 shrink-0 border-b-hairline border-separator pb-3">
          <GlobalDateRange variant="sidebar" />
        </div>

        {/* Einzige scrollende Zone der Sidebar. -mx/px lässt Platz für die
            Aktiv-Markierung (-left-1.5), die overflow sonst abschneiden würde. */}
        <nav
          data-testid="sidebar-nav"
          aria-label="Hauptnavigation"
          className="-mx-1.5 flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-1.5"
        >
          {primaryNav.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end ?? false} className={sidebarLink}>
              {(state) => (
                <>
                  {renderActiveRail(state)}
                  <span className={cx('shrink-0', state.isActive ? 'opacity-100' : 'opacity-70')}>
                    {n.icon}
                  </span>
                  {n.label}
                </>
              )}
            </NavLink>
          ))}

          {isAdmin && (
            <>
              <div className="px-2.5 pt-4 pb-1.5 text-caption-bold text-tertiary uppercase">
                Administration
              </div>
              {ADMIN_NAV.map((n) => (
                <NavLink key={n.to} to={n.to} className={sidebarLink}>
                  {(state) => (
                    <>
                      {renderActiveRail(state)}
                      <span
                        className={cx('shrink-0', state.isActive ? 'opacity-100' : 'opacity-70')}
                      >
                        {n.icon}
                      </span>
                      {n.label}
                    </>
                  )}
                </NavLink>
              ))}
            </>
          )}

          {billingSections.length > 0 && (
            <>
              <div className="px-2.5 pt-4 pb-1.5 text-caption-bold text-tertiary uppercase">
                Abrechnung
              </div>
              {billingSections.map((n) => (
                <NavLink key={n.to} to={n.to} className={sidebarLink} data-testid="sidebar-billing">
                  {(state) => (
                    <>
                      {renderActiveRail(state)}
                      <span
                        className={cx('shrink-0', state.isActive ? 'opacity-100' : 'opacity-70')}
                      >
                        {n.icon}
                      </span>
                      {n.label}
                    </>
                  )}
                </NavLink>
              ))}
            </>
          )}

          {pendingCount > 0 ? (
            <NavLink to="/sync" className={sidebarLink} data-testid="sidebar-sync">
              {(state) => (
                <>
                  {renderActiveRail(state)}
                  <span className={cx('shrink-0', state.isActive ? 'opacity-100' : 'opacity-70')}>
                    <CloudUpload size={18} />
                  </span>
                  Synchronisierung
                  <span
                    className={cx(
                      'ml-auto rounded-pill px-1.5 py-0.5 text-[10px] font-bold text-white',
                      pendingBadge,
                    )}
                  >
                    {pendingCount}
                  </span>
                </>
              )}
            </NavLink>
          ) : null}
        </nav>

        <div
          data-testid="sidebar-footer"
          className="flex shrink-0 items-center gap-1 border-t-hairline border-separator px-1 pt-3"
        >
          <NavLink
            to="/mehr"
            aria-label="Profil & Einstellungen"
            data-testid="sidebar-profile"
            className={({ isActive }) =>
              cx(
                'flex min-w-0 flex-1 items-center gap-2 rounded-pill px-1.5 py-1.5 transition-colors',
                isActive ? 'bg-fill' : 'hover:bg-fill/60',
              )
            }
          >
            <Avatar name={me?.username ?? '–'} role={me ? ROLE_LABELS[me.role] : ''} />
            <Settings size={16} aria-hidden className="shrink-0 text-tertiary" />
          </NavLink>
          <button
            type="button"
            onClick={() => void handleLogout()}
            aria-label="Abmelden"
            data-testid="sidebar-logout"
            disabled={!isOnline}
            title={isOnline ? 'Abmelden' : 'Abmelden ist offline nicht möglich'}
            className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-tertiary transition-colors hover:bg-fill hover:text-danger disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-tertiary"
          >
            <LogOut size={16} aria-hidden />
          </button>
        </div>
      </aside>

      {/* ============ Main + Mobile-Chrome ============ */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {/* Mobile-Header */}
        <header
          data-testid="app-mobile-header"
          className="sticky top-0 z-20 flex items-center justify-between gap-2 border-b-hairline border-border bg-surface px-4 pt-safe-top pb-2.5 glass md:hidden"
        >
          <div className="pt-3">
            <LogoLockup size="sm" versionTestId="mobile-version" />
          </div>
          <div className="flex items-center gap-2 pt-3">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              data-testid="mobile-search"
              aria-label="Suche öffnen"
              className="flex h-8 w-8 items-center justify-center rounded-full text-tertiary transition-colors hover:bg-fill hover:text-label"
            >
              <Search size={18} />
            </button>
            <span className="text-caption text-tertiary">{me?.username}</span>
          </div>
        </header>

        {/* Mobile Datums-Leiste — nur auf datums-relevanten Seiten, direkt
            unter dem Sticky-Header. */}
        {showMobileDateBar ? (
          <div className="border-b-hairline border-border bg-surface px-4 py-1 md:hidden">
            <GlobalDateRange variant="mobile" />
          </div>
        ) : null}

        <OfflineBanner />

        {/* Desktop: kein Scroll-Container (clip statt hidden/auto) — die Seite scrollt
            am Dokument, damit Sidebar und Seitenüberschrift am Viewport kleben können. */}
        <main className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto pb-24 md:overflow-x-clip md:overflow-y-visible md:pb-8">
          {children}
        </main>

        {/* Mobile-Bottom-Tab-Bar */}
        <nav
          data-testid="app-tabbar"
          className={cx(
            'fixed right-0 bottom-0 left-0 z-20 grid grid-cols-4',
            'border-t-hairline border-border bg-surface-high glass',
            'pb-safe-bottom md:hidden',
          )}
        >
          <NavLink to="/" end className={tabBarLink}>
            <LayoutDashboard size={22} strokeWidth={2} />
            <span>Dashboard</span>
          </NavLink>

          {/* Erfassen-CTA — prominenter Plus-Button im Primary-Gradient (nicht für Leser) */}
          {mayRecord ? (
            <NavLink
              to="/erfassen"
              aria-label="Neue Erfassung"
              className="flex flex-col items-center gap-1 pt-1.5 pb-1.5"
            >
              {({ isActive }) => (
                <>
                  <span
                    className={cx(
                      'flex h-9 w-9 items-center justify-center rounded-[12px]',
                      'text-white shadow-glow-primary bg-gradient-primary',
                      isActive && 'ring-2 ring-primary ring-offset-2 ring-offset-surface-high',
                    )}
                  >
                    <Plus size={20} strokeWidth={2.5} aria-hidden />
                  </span>
                  <span
                    className={cx(
                      'text-[10px] font-medium tracking-tight',
                      isActive ? 'text-primary' : 'text-tertiary',
                    )}
                  >
                    Erfassen
                  </span>
                </>
              )}
            </NavLink>
          ) : null}

          <NavLink to="/erfassungen" className={tabBarLink}>
            <ClipboardList size={22} strokeWidth={2} />
            <span>Erfassungen</span>
          </NavLink>
          {mayRecord ? null : (
            <NavLink to="/auswertungen" className={tabBarLink}>
              <BarChart3 size={22} strokeWidth={2} />
              <span>Auswertungen</span>
            </NavLink>
          )}
          <NavLink to="/mehr" className={tabBarLink}>
            <span className="relative">
              <MoreHorizontal size={22} strokeWidth={2} />
              {pendingCount > 0 ? (
                <span
                  data-testid="tabbar-sync-badge"
                  className={cx(
                    'absolute -top-1.5 -right-2.5 flex h-4 min-w-4 items-center justify-center rounded-pill px-1 text-[9px] font-bold text-white',
                    pendingBadge,
                  )}
                >
                  {pendingCount}
                </span>
              ) : null}
            </span>
            <span>Mehr</span>
          </NavLink>
        </nav>
      </div>

      {/* Globale Suche — Mobile + Desktop teilen sich das gleiche Sheet. */}
      <GlobalSearchSheet open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  );
}
