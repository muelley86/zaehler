/** Die Spalte rechts rollt für sich und passt immer ins Fenster. */

import { useLayoutEffect, type RefObject } from 'react';

/** Abstand zum Fensterrand, wie `top-4`. */
const GAP_PX = 16;

/**
 * Am Seitenanfang steht die Spalte unter dem Titel, weiter unten klebt sie am
 * Fenster. Eine feste Höhe reichte daher oben über den unteren Rand hinaus.
 */
function fitToWindow(column: HTMLElement): void {
  const top = Math.max(column.getBoundingClientRect().top, GAP_PX);
  column.style.maxHeight = `${window.innerHeight - top - GAP_PX}px`;
}

function scrollToTop(column: HTMLElement): void {
  column.scrollTop = 0;
}

function useFitToWindow(box: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const column = box.current;
    if (!column) return;
    const fit = () => fitToWindow(column);
    const listening = new AbortController();
    const options = { signal: listening.signal, passive: true };
    window.addEventListener('scroll', fit, options);
    window.addEventListener('resize', fit, options);
    // Hinweise über der Seite verschieben die Spalte, ohne dass jemand scrollt.
    const observer = new ResizeObserver(fit);
    observer.observe(document.body);
    fit();
    return () => {
      listening.abort();
      observer.disconnect();
    };
  }, [box]);
}

/** `shownKey` nennt den Inhalt: Wechselt er, beginnt die Spalte wieder oben. */
export function useColumnScroll(
  box: RefObject<HTMLElement | null>,
  shownKey: number | string,
): void {
  useFitToWindow(box);
  useLayoutEffect(() => {
    if (box.current) scrollToTop(box.current);
  }, [box, shownKey]);
}
