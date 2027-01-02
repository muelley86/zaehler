/**
 * Rückfragen der App anstelle der Browserfenster `confirm`, `prompt` und `alert`.
 * Gezeigt werden sie von `DialogHost`, der einmal neben der App eingehängt ist.
 */

export interface ConfirmOptions {
  title: string;
  text?: string;
  /** Nennt die Handlung, nicht „OK“. */
  confirmLabel: string;
  destructive?: boolean;
  /** Läuft bei offenem Dialog. Scheitert es, steht der Grund dort und man kann es erneut versuchen. */
  run?: () => Promise<void>;
  /** Meldung, wenn der Fehler selbst keinen Grund nennt. */
  errorText?: string;
}

export interface TextOptions {
  title: string;
  label: string;
  hint?: string;
  confirmLabel: string;
  /** Eingabe samt Leerraum am Rand übernehmen (Passwörter). */
  verbatim?: boolean;
  minLength?: number;
  run?: (value: string) => Promise<void>;
  errorText?: string;
}

export interface MessageOptions {
  title: string;
  text: string;
}

export type DialogRequest = { id: number } & (
  | { kind: 'confirm'; options: ConfirmOptions; settle: (confirmed: boolean) => void }
  | { kind: 'text'; options: TextOptions; settle: (value: string | null) => void }
  | { kind: 'message'; options: MessageOptions; settle: () => void }
);

let queue: readonly DialogRequest[] = [];
let nextId = 1;
/** Rückfragen, deren Handlung gerade läuft. */
const running = new Set<number>();
const listeners = new Set<() => void>();

function update(next: readonly DialogRequest[]): void {
  queue = next;
  listeners.forEach((notify) => notify());
}

function remove(id: number): void {
  update(queue.filter((request) => request.id !== id));
}

/** `true`, wenn bestätigt wurde und `run` gelungen ist. */
export function askConfirm(options: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    const id = nextId++;
    const settle = (confirmed: boolean) => {
      remove(id);
      resolve(confirmed);
    };
    update([...queue, { id, kind: 'confirm', options, settle }]);
  });
}

/** Der eingegebene Text ohne Leerraum am Rand (außer `verbatim`), `null` bei Abbruch. */
export function askText(options: TextOptions): Promise<string | null> {
  return new Promise((resolve) => {
    const id = nextId++;
    const settle = (value: string | null) => {
      remove(id);
      resolve(value);
    };
    update([...queue, { id, kind: 'text', options, settle }]);
  });
}

export function showMessage(options: MessageOptions): Promise<void> {
  return new Promise((resolve) => {
    const id = nextId++;
    const settle = () => {
      remove(id);
      resolve();
    };
    update([...queue, { id, kind: 'message', options, settle }]);
  });
}

/** Führt die Handlung eines Dialogs aus. */
export async function runDialog(id: number, run: () => Promise<void>): Promise<void> {
  running.add(id);
  try {
    await run();
  } finally {
    running.delete(id);
  }
}

export function isDialogOpen(id: number): boolean {
  return queue.some((request) => request.id === id);
}

/**
 * Wie „Abbrechen“ für alle offenen Rückfragen, etwa nach einem Seitenwechsel. Was schon läuft,
 * lässt sich nicht zurückholen: Der Dialog verschwindet, die Antwort kommt mit dem Ergebnis.
 */
export function cancelDialogs(): void {
  for (const request of queue) {
    if (running.has(request.id)) {
      remove(request.id);
      continue;
    }
    if (request.kind === 'confirm') request.settle(false);
    else if (request.kind === 'text') request.settle(null);
    else request.settle();
  }
}

export function currentDialog(): DialogRequest | null {
  return queue[0] ?? null;
}

export function subscribeDialogs(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
