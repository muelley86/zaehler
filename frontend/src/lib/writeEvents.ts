/**
 * Signal „Server hat eine Änderung angenommen“ als schlanker Modul-Emitter, analog
 * zu `authEvents.ts`. `lib/api.ts` meldet hier jede erfolgreiche schreibende Anfrage,
 * damit Zwischenspeicher sich auffrischen, ohne dass jedes Formular daran denkt.
 */

type WriteListener = (path: string) => void;

const listeners = new Set<WriteListener>();

/** `path` wie beim Aufruf von `api`, also ohne `/api/v1`. */
export function reportWrite(path: string): void {
  for (const listener of listeners) {
    listener(path);
  }
}

/** Auf Änderungen hören. Rückgabe: unsubscribe. */
export function subscribeWrites(listener: WriteListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
