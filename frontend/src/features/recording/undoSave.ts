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

/** `sending`: schon versucht oder weg, also nicht mehr zurückzuholen. */
async function withdraw(itemIds: string[]): Promise<{ removed: number; sending: number }> {
  if (itemIds.length === 0) return { removed: 0, sending: 0 };
  try {
    const { withdrawn, tooLate } = await withdrawItems(itemIds);
    return { removed: withdrawn.length, sending: tooLate.length };
  } catch {
    return { removed: 0, sending: 0 }; // IndexedDB nicht nutzbar: Alle zählen als gescheitert.
  }
}

export async function undoSave(saved: {
  readingIds: number[];
  itemIds: string[];
}): Promise<{ removed: number; failed: number; sending: number }> {
  const queued = await withdraw(saved.itemIds);
  let removed = queued.removed;
  for (const id of saved.readingIds) {
    if (await deleteReading(id)) removed += 1;
  }
  const failed = saved.readingIds.length + saved.itemIds.length - removed;
  return { removed, failed, sending: queued.sending };
}
