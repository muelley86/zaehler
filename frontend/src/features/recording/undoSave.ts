/** Nimmt eine gerade gespeicherte Erfassung zurück, online und in der Warteschlange. */

import { ApiError, api } from '@/lib/api';
import { withdrawItems } from '@/lib/offline/outbox';

/** Schon weg (404) heißt entfernt: Das Ziel ist erreicht. */
async function deleteReading(id: number): Promise<boolean> {
  try {
    await api.delete(`/readings/${id}`);
    return true;
  } catch (err) {
    return err instanceof ApiError && err.status === 404;
  }
}

export interface UndoResult {
  removed: number;
  /** Davon aus der Warteschlange genommen, obwohl der Stand schon am Server liegen kann. */
  maybeArrived: number;
  failed: number;
  /** Davon schon versucht oder weg, also nicht mehr zurückzuholen. */
  sending: number;
  /** Davon noch in der Warteschlange. */
  waiting: number;
}

const NOTHING = { removed: 0, maybeArrived: 0, sending: 0, waiting: 0 };

async function withdraw(itemIds: string[]): Promise<Omit<UndoResult, 'failed'>> {
  if (itemIds.length === 0) return NOTHING;
  try {
    const { withdrawn, maybeArrived, tooLate, waiting } = await withdrawItems(itemIds);
    return {
      removed: withdrawn.length,
      maybeArrived: maybeArrived.length,
      sending: tooLate.length,
      waiting: waiting.length,
    };
  } catch {
    return NOTHING; // IndexedDB nicht nutzbar: Alle zählen als gescheitert.
  }
}

/** Nach einem Benutzerwechsel gälte für den Rest ein fremdes Cookie: `isCurrent` bricht ab. */
export async function undoSave(
  saved: { readingIds: number[]; itemIds: string[] },
  isCurrent: () => boolean = () => true,
): Promise<UndoResult> {
  const queued = await withdraw(saved.itemIds);
  let removed = queued.removed;
  for (const id of saved.readingIds) {
    if (!isCurrent()) break;
    if (await deleteReading(id)) removed += 1;
  }
  const failed = saved.readingIds.length + saved.itemIds.length - removed;
  return { ...queued, removed, failed };
}
