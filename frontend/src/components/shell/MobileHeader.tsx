import { ChevronLeft, Search } from 'lucide-react';
import { useLocation } from 'react-router';

import { RECORD_PATH } from './navItems';
import { useGoBack } from './useGoBack';

const ICON_BUTTON =
  'flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors active:bg-white/15';

/**
 * Kopfzeile am Handy: Zurück, Seitentitel, eine Aktion. Titel und Aktion zeichnet
 * die Seite über `LargeTitle` in die beiden Ziele.
 */
export function MobileHeader({
  onSearch,
  titleRef,
  actionRef,
}: {
  onSearch: () => void;
  titleRef: (el: HTMLElement | null) => void;
  actionRef: (el: HTMLElement | null) => void;
}) {
  const { pathname } = useLocation();
  const { canGoBack, goBack } = useGoBack();

  return (
    <header
      data-testid="app-mobile-header"
      className="on-brand sticky top-0 z-30 flex h-(--app-header) items-center gap-1 bg-brand pt-safe-top pr-1.5 pl-4 text-on-brand md:hidden"
    >
      {canGoBack ? (
        <button
          type="button"
          onClick={goBack}
          aria-label="Zurück"
          data-testid="header-back"
          className={`${ICON_BUTTON} -ml-3`}
        >
          <ChevronLeft size={26} aria-hidden />
        </button>
      ) : null}
      <div ref={titleRef} className="min-w-0 flex-1 text-title-3" />
      <div ref={actionRef} className="flex shrink-0 items-center" />
      {/* Auf Erfassen steht hier der QR-Scanner der Seite. */}
      {pathname === RECORD_PATH ? null : (
        <button
          type="button"
          onClick={onSearch}
          aria-label="Suche öffnen"
          data-testid="mobile-search"
          className={ICON_BUTTON}
        >
          <Search size={22} aria-hidden />
        </button>
      )}
    </header>
  );
}
