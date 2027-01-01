/** Hält das Eingabefeld am Handy über der Speichern-Leiste und der Meldung darüber. */

import { useEffect, useRef } from 'react';

/** So lange kann die Tastatur nach dem Aufgehen noch ihre Höhe ändern. */
const SETTLE_MS = 1000;
/** Ohne weitere Änderung gilt ihre Animation als beendet. */
const QUIET_MS = 150;

/** Leiste, 48 px Meldung und etwas Luft. */
export const ABOVE_BAR = 'max-md:scroll-mb-[calc(var(--app-bottom)+var(--save-bar,5rem)+4.5rem)]';

/**
 * Scrollt beim Aufgehen der Tastatur und beim Wechsel des Feldes, dazu einmal
 * nach der Animation. Sonst nie: Wer selbst scrollt, würde zurückgezogen.
 */
function keepFieldAboveBar(form: HTMLFormElement): () => void {
  const root = document.documentElement;
  const isOpen = () => root.dataset['keyboard'] === 'open';
  const listening = new AbortController();
  const options = { signal: listening.signal, passive: true };
  let wasOpen = isOpen();
  let settleUntil = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const reveal = () => {
    const field = document.activeElement;
    if (!isOpen() || !(field instanceof HTMLInputElement) || !form.contains(field)) return;
    field.scrollIntoView({ block: 'nearest' });
  };
  const begin = () => {
    settleUntil = performance.now() + SETTLE_MS;
    reveal();
  };
  const leaveAlone = () => {
    settleUntil = 0;
    clearTimeout(timer);
  };
  const settle = () => {
    if (performance.now() > settleUntil) return;
    clearTimeout(timer);
    timer = setTimeout(reveal, QUIET_MS);
  };
  // `useKeyboardInset` setzt denselben Wert bei jedem Scrollen neu; nur der Wechsel zählt.
  const observer = new MutationObserver(() => {
    const opened = isOpen() && !wasOpen;
    wasOpen = isOpen();
    if (opened) begin();
  });
  observer.observe(root, { attributeFilter: ['data-keyboard'] });
  form.addEventListener('focusin', begin, options);
  window.visualViewport?.addEventListener('resize', settle, options);
  for (const type of ['touchmove', 'wheel']) window.addEventListener(type, leaveAlone, options);
  return () => {
    observer.disconnect();
    listening.abort();
    clearTimeout(timer);
  };
}

export function useFieldAboveBar() {
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => (ref.current ? keepFieldAboveBar(ref.current) : undefined), []);
  return ref;
}
