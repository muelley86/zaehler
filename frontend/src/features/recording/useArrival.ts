import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { NavigationType, useNavigationType } from 'react-router';

/** Im Formular das erste Zählerfeld, sonst die Überschrift der Ansicht. */
function focusStart(box: HTMLElement | null): void {
  const target =
    box?.querySelector<HTMLElement>('[data-register-fields] input') ??
    box?.querySelector<HTMLElement>('h2[tabindex]');
  target?.focus({ preventScroll: true });
}

/**
 * Wechsel der Ansicht innerhalb von `/erfassen`. Beim Ersetzen der Adresse lässt
 * `useScrollRestoration` die Seite stehen, hier beginnt sie oben. Den Fokus
 * bekommt das Neue nur nach `expectFocus()`, also wenn der Benutzer weitergeht:
 * Beim ersten Öffnen soll keine Bildschirmtastatur aufgehen.
 */
export function useArrival(viewKey: string, box: RefObject<HTMLElement | null>) {
  const navigationType = useNavigationType();
  const shown = useRef(viewKey);
  const focusNext = useRef(false);
  useEffect(() => {
    if (shown.current === viewKey) return;
    shown.current = viewKey;
    if (navigationType === NavigationType.Replace) window.scrollTo(0, 0);
    if (!focusNext.current) return;
    focusNext.current = false;
    focusStart(box.current);
  }, [viewKey, navigationType, box]);
  return {
    expectFocus: () => {
      focusNext.current = true;
    },
  };
}
