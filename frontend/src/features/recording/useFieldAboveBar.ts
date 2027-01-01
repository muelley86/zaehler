/** Hält das Eingabefeld am Handy über der Speichern-Leiste und der Meldung darüber. */

import { useEffect, useRef } from 'react';

/** Leiste, 48 px Meldung und etwas Luft. */
export const ABOVE_BAR = 'max-md:scroll-mb-[calc(var(--app-bottom)+var(--save-bar,5rem)+4.5rem)]';

/**
 * Die Tastatur geht erst nach dem Fokus auf (`useKeyboardInset`), beim Wechsel
 * des Feldes ist sie schon offen. In beiden Fällen muss das Feld sichtbar sein.
 */
export function useFieldAboveBar() {
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const root = document.documentElement;
    const form = ref.current;
    if (!form) return;
    const reveal = () => {
      const field = document.activeElement;
      if (root.dataset['keyboard'] !== 'open' || !(field instanceof HTMLInputElement)) return;
      if (form.contains(field)) field.scrollIntoView({ block: 'nearest' });
    };
    const observer = new MutationObserver(reveal);
    observer.observe(root, { attributeFilter: ['data-keyboard'] });
    form.addEventListener('focusin', reveal);
    return () => {
      observer.disconnect();
      form.removeEventListener('focusin', reveal);
    };
  }, []);
  return ref;
}
