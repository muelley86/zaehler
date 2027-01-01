import { useLayoutEffect, useRef, type RefObject } from 'react';
import { useLocation } from 'react-router';

const DURATION_MS = 180;

/**
 * Blendet den Seiteninhalt beim Wechsel kurz ein. Nur `opacity`: ein `transform`
 * am Vorfahren würde die feste Speicherleiste aus dem Fenster verschieben.
 */
export function usePageTransition(ref: RefObject<HTMLElement | null>): void {
  const { pathname } = useLocation();
  const shown = useRef(pathname);

  useLayoutEffect(() => {
    if (shown.current === pathname) return;
    shown.current = pathname;
    const element = ref.current;
    if (!element || typeof element.animate !== 'function') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    element.animate({ opacity: [0.3, 1] }, { duration: DURATION_MS, easing: 'ease-out' });
  }, [pathname, ref]);
}
