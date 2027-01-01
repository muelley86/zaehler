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

async function countWithdrawn(itemIds: string[]): Promise<number> {
  if (itemIds.length === 0) return 0;
  try {
    return (await withdrawItems(itemIds)).withdrawn.length;
  } catch {
    return 0; // IndexedDB nicht nutzbar: Alle zählen als gescheitert.
  }
}

export async function undoSave(saved: {
  readingIds: number[];
  itemIds: string[];
}): Promise<{ removed: number; failed: number }> {
  let removed = await countWithdrawn(saved.itemIds);
  for (const id of saved.readingIds) {
    if (await deleteReading(id)) removed += 1;
  }
  return { removed, failed: saved.readingIds.length + saved.itemIds.length - removed };
}
