/**
 * Layout-Wrapper fuer alle Routen unter ``/admin/*``.
 *
 * Eingebunden in {@link App} als Outlet-Parent; rendert links eine
 * Sub-Sidebar (Desktop, ~ 13rem) bzw. oben einen sticky horizontalen
 * Tab-Strip (Mobile/Tablet < md) und reicht den Page-Content via
 * ``<Outlet />`` durch. Der frueher pro Page wiederholte ``PageContainer``-
 * Helper (``relative min-h-full overflow-hidden bg-bg md:overflow-clip`` + {@link PageGlows} +
 * ``space-y-5 p-4 pb-12 md:p-7``) ist hierhin gewandert. Sub-Pages rendern
 * nur noch ihren Inhalt als Fragment.
 */

import { LayoutGrid } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router';

import { PageGlows } from '@/components/PageGlows';
import { cx } from '@/components/ui/cx';
import { useAuth } from '@/features/auth/auth-context';

import { sectionsFor } from './adminNav';

const subNavLink = ({ isActive }: { isActive: boolean }) =>
  cx(
    'relative flex items-center gap-2.5 rounded-pill px-2.5 py-2 text-body-sm tracking-tight transition-colors',
    isActive
      ? 'bg-fill font-semibold text-label'
      : 'font-medium text-secondary hover:bg-fill/60 hover:text-label',
  );

const chipLink = ({ isActive }: { isActive: boolean }) =>
  cx(
    'flex min-h-10 shrink-0 items-center rounded-pill px-3 text-caption font-semibold tracking-tight transition-colors',
    isActive ? 'bg-surface-solid text-label shadow-glass' : 'text-tertiary hover:text-secondary',
  );

export function AdminLayout() {
  const { me } = useAuth();
  const sichtbar = sectionsFor(me);
  const { pathname } = useLocation();
  const stripRef = useRef<HTMLDivElement>(null);

  // Die mobile Leiste ist breiter als der Bildschirm: aktiven Eintrag mittig ins Bild holen.
  // Bewusst kein scrollIntoView: das verschiebt auch den Seiten-Container (overflow-hidden).
  useEffect(() => {
    const strip = stripRef.current;
    const aktiv = strip?.querySelector<HTMLElement>('a[aria-current="page"]');
    if (!strip || !aktiv) return;
    strip.scrollLeft = aktiv.offsetLeft - (strip.clientWidth - aktiv.offsetWidth) / 2;
  }, [pathname]);

  return (
    <div className="relative min-h-full overflow-hidden bg-bg md:overflow-clip">
      <PageGlows accent="electricity" />
      <div className="relative z-10 flex flex-col md:flex-row">
        {/* Desktop: Sub-Sidebar links */}
        <aside
          data-testid="admin-sub-sidebar"
          aria-label="Verwaltungsmenü"
          className="hidden md:sticky md:top-0 md:block md:h-dvh md:w-52 md:shrink-0 md:self-start md:overflow-y-auto md:border-r-hairline md:border-border md:p-4"
        >
          <div className="px-2 pb-2 text-caption-bold text-tertiary uppercase">Verwaltung</div>
          <nav aria-label="Verwaltung" className="flex flex-col gap-0.5">
            <NavLink to="/admin" end className={subNavLink}>
              <LayoutGrid size={18} className="shrink-0 opacity-70" />
              Übersicht
            </NavLink>
            {sichtbar.map((s) => (
              <NavLink key={s.to} to={s.to} className={subNavLink}>
                <span className="shrink-0 opacity-70">{s.icon}</span>
                {s.label}
              </NavLink>
            ))}
          </nav>
        </aside>

        {/* Mobile/schmal: horizontaler Tab-Strip oben (sticky, scrollbar) */}
        <div
          ref={stripRef}
          data-testid="admin-tab-strip"
          className="sticky top-0 z-10 mb-1 overflow-x-auto border-b-hairline border-border bg-surface/80 backdrop-blur-sm md:hidden"
        >
          <nav aria-label="Verwaltung" className="flex gap-1 px-4 py-2">
            <NavLink to="/admin" end className={chipLink}>
              Übersicht
            </NavLink>
            {sichtbar.map((s) => (
              <NavLink key={s.to} to={s.to} className={chipLink}>
                {s.short ?? s.label}
              </NavLink>
            ))}
          </nav>
        </div>

        {/* Outlet (Page-Content) */}
        <div className="min-w-0 flex-1 space-y-5 p-4 pb-12 md:p-7 md:pb-12">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
