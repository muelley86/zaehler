/**
 * Rahmen der angemeldeten App. Unter 768 px Kopfzeile oben und Tab-Leiste unten,
 * darüber die Leiste links. Gescrollt wird immer das Dokument: `<main>` ist nie
 * selbst ein Scroll-Container, sonst kleben Titel und Leisten nicht.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router';

import { GlobalSearchSheet } from '@/features/_shell/GlobalSearchSheet';
import { useLogoutFlow } from '@/features/auth/useLogoutFlow';
import { useOnlineStatus } from '@/features/offline/offline-context';
import { pendingAgeLevel, pendingBadgeClass } from '@/lib/offline/pendingAge';

import { GlobalDateRange } from './GlobalDateRange';
import { OfflineBanner } from './OfflineBanner';
import { MobileHeader } from './shell/MobileHeader';
import { NavRail } from './shell/NavRail';
import { usesDateRange } from './shell/navItems';
import { PageHeaderContext } from './shell/page-header-context';
import { TabBar } from './shell/TabBar';
import { useKeyboardInset } from './shell/useKeyboardInset';
import { usePageTransition } from './shell/usePageTransition';
import { useScrollRestoration } from './shell/useScrollRestoration';

/** ⌘K / Strg+K öffnet die Suche, außer es liegt schon ein Dialog offen. */
function useSearchShortcut(openSearch: () => void) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key.toLowerCase() !== 'k' || !(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey)
        return;
      e.preventDefault();
      if (document.querySelector('[role="dialog"]') === null) openSearch();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [openSearch]);
}

export function AppShell({ children }: { children: ReactNode }) {
  const { isOnline, pendingCount, oldestPendingAt } = useOnlineStatus();
  // Die Anzahl färbt sich, wenn Einträge zu lange liegen (iOS verwirft sie sonst).
  const pendingBadge = pendingBadgeClass(pendingAgeLevel(oldestPendingAt));
  const handleLogout = useLogoutFlow();
  const { pathname } = useLocation();

  const [searchOpen, setSearchOpen] = useState(false);
  const openSearch = useCallback(() => setSearchOpen(true), []);
  useSearchShortcut(openSearch);

  const mainRef = useRef<HTMLElement>(null);
  useKeyboardInset();
  usePageTransition(mainRef);
  useScrollRestoration(mainRef);

  const [title, setTitle] = useState<HTMLElement | null>(null);
  const [action, setAction] = useState<HTMLElement | null>(null);
  const slots = useMemo(() => ({ title, action }), [title, action]);

  return (
    <div className="flex min-h-full w-full min-w-0 flex-col md:flex-row">
      <NavRail
        onSearch={openSearch}
        onLogout={() => void handleLogout()}
        isOnline={isOnline}
        pendingCount={pendingCount}
        pendingBadge={pendingBadge}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <MobileHeader onSearch={openSearch} titleRef={setTitle} actionRef={setAction} />
        {usesDateRange(pathname) ? (
          <div className="border-b-hairline border-border bg-surface px-2 py-1 md:hidden">
            <GlobalDateRange variant="mobile" />
          </div>
        ) : null}
        <OfflineBanner />
        {/* Abstand ohne Tastatur gerechnet: Ändert sich beim Scrollen die Seitenhöhe, springt die Seite. */}
        <main
          ref={mainRef}
          className="min-w-0 flex-1 overflow-x-clip pb-[calc(var(--app-tabbar)+1rem)]"
        >
          <PageHeaderContext value={slots}>{children}</PageHeaderContext>
        </main>
        <TabBar pendingCount={pendingCount} pendingBadge={pendingBadge} />
      </div>

      <GlobalSearchSheet open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  );
}
