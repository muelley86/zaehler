import { useEffect } from 'react';

/** Mehrere Dialoge können zugleich offen sein und in beliebiger Folge schließen. */
let lockCount = 0;
let previousOverflow = '';

/**
 * Hält den Hintergrund fest, solange ein Dialog offen ist. Gesperrt wird `html`,
 * nicht `body`: `body` ist fest 100 % hoch und würde mit `overflow: hidden` selbst
 * zum Scroll-Container. Die Seite spränge dann auf Position 0 und bliebe dort.
 */
export function useScrollLock(locked: boolean): void {
  useEffect(() => {
    if (!locked) return;
    const root = document.documentElement;
    if (lockCount === 0) {
      previousOverflow = root.style.overflow;
      root.style.overflow = 'hidden';
    }
    lockCount += 1;
    return () => {
      lockCount -= 1;
      if (lockCount === 0) root.style.overflow = previousOverflow;
    };
  }, [locked]);
}
