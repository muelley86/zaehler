import { useEffect } from 'react';

/**
 * Hält den Hintergrund fest, solange ein Dialog offen ist. Gesperrt wird `html`,
 * nicht `body`: `body` ist fest 100 % hoch und würde mit `overflow: hidden` selbst
 * zum Scroll-Container. Die Seite spränge dann auf Position 0 und bliebe dort.
 */
export function useScrollLock(locked: boolean): void {
  useEffect(() => {
    if (!locked) return;
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = 'hidden';
    return () => {
      root.style.overflow = previous;
    };
  }, [locked]);
}
