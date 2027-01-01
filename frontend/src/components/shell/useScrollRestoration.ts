/**
 * Scrollposition wie in einer installierten App: vorwärts beginnt jede Seite
 * oben, Zurück führt an die alte Stelle. Nötig, weil `BrowserRouter` das nicht
 * mitbringt und der Browser die Position setzt, bevor die Daten da sind.
 */

import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { NavigationType, useLocation, useNavigationType } from 'react-router';

const STORAGE_KEY = 'app.scroll';
const MAX_ENTRIES = 50;
/** So lange darf eine Seite nachladen, bis ihre alte Höhe wieder erreicht ist. */
const RESTORE_TIMEOUT_MS = 5000;

type Positions = Map<string, number>;

function loadPositions(): Positions {
  try {
    const parsed: unknown = JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) ?? '[]');
    if (!Array.isArray(parsed)) return new Map();
    const entries: unknown[] = parsed;
    return new Map(
      entries.filter(
        (e): e is [string, number] =>
          Array.isArray(e) && typeof e[0] === 'string' && typeof e[1] === 'number',
      ),
    );
  } catch {
    return new Map();
  }
}

function storePositions(positions: Positions): void {
  try {
    const newest = [...positions].slice(-MAX_ENTRIES);
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(newest));
  } catch {
    /* Speicher voll oder gesperrt: nach dem Neuladen beginnt die Seite oben. */
  }
}

/** Scrollt nach `top`, sobald die Seite hoch genug ist. Rückgabe: abbrechen. */
function restoreWhenReady(content: HTMLElement | null, top: number, onEnd: () => void): () => void {
  let timer = 0;
  let observer: ResizeObserver | null = null;

  function stop() {
    window.clearTimeout(timer);
    observer?.disconnect();
    observer = null;
    for (const type of ['wheel', 'touchstart', 'keydown']) window.removeEventListener(type, end);
  }
  function end() {
    stop();
    onEnd();
  }
  function tryScroll(): boolean {
    window.scrollTo(0, top);
    return document.documentElement.scrollHeight - window.innerHeight >= top;
  }

  if (tryScroll() || !content) {
    onEnd();
    return () => {};
  }
  observer = new ResizeObserver(() => {
    if (observer && tryScroll()) end();
  });
  observer.observe(content);
  // Wer selbst scrollt, soll nicht zurückgerissen werden.
  for (const type of ['wheel', 'touchstart', 'keydown']) {
    window.addEventListener(type, end, { passive: true });
  }
  timer = window.setTimeout(end, RESTORE_TIMEOUT_MS);
  return stop;
}

/**
 * @param contentRef Seiteninhalt, der beim Nachladen wächst. `body` eignet sich
 *   nicht: er ist fest 100 % hoch, der Inhalt läuft nur darüber hinaus.
 */
export function useScrollRestoration(contentRef: RefObject<HTMLElement | null>): void {
  const { key, pathname } = useLocation();
  const navigationType = useNavigationType();
  const positions = useRef<Positions | null>(null);
  const current = useRef<{ id: string; pathname: string } | null>(null);
  const restoring = useRef(false);

  useLayoutEffect(() => {
    const known = (positions.current ??= loadPositions());
    // Mit Pfad: der erste Eintrag jeder Sitzung heißt bei react-router „default“.
    const id = `${key}|${pathname}`;
    const previous = current.current;
    current.current = { id, pathname };

    if (navigationType === NavigationType.Pop) {
      const top = known.get(id);
      if (top === undefined) {
        if (previous) window.scrollTo(0, 0);
        return;
      }
      restoring.current = true;
      const cancel = restoreWhenReady(contentRef.current, top, () => {
        restoring.current = false;
      });
      return () => {
        cancel();
        restoring.current = false;
      };
    }
    // Filter und Deep-Links schreiben die Adresse derselben Seite um.
    if (navigationType === NavigationType.Replace && previous?.pathname === pathname) {
      known.set(id, window.scrollY);
      return;
    }
    window.scrollTo(0, 0);
  }, [key, pathname, navigationType, contentRef]);

  useEffect(() => {
    const before = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    function remember() {
      if (restoring.current || !current.current) return;
      positions.current?.set(current.current.id, window.scrollY);
    }
    function persist() {
      if (positions.current) storePositions(positions.current);
    }
    window.addEventListener('scroll', remember, { passive: true });
    window.addEventListener('pagehide', persist);
    return () => {
      window.history.scrollRestoration = before;
      window.removeEventListener('scroll', remember);
      window.removeEventListener('pagehide', persist);
    };
  }, []);
}

/** Erneutes Antippen des aktiven Reiters scrollt nach oben, statt neu zu navigieren. */
export function useTabTap(): (to: string, event: { preventDefault: () => void }) => void {
  const { pathname, search } = useLocation();
  return useCallback(
    (to, event) => {
      if (pathname !== to || search !== '') return;
      event.preventDefault();
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
    },
    [pathname, search],
  );
}
