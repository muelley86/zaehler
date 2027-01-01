/**
 * Aktiver Stammdaten-Snapshot: Messstellen + letzte Zählerstände werden bei
 * jedem erfolgreichen Serverkontakt komplett in IndexedDB gespiegelt.
 *
 * Damit ist die ERFASSUNG offline garantiert möglich — unabhängig davon,
 * welche Seiten zuletzt besucht wurden (der passive SW-HTTP-Cache deckt nur
 * Besuchtes ab und unterliegt LRU-Verdrängung). Der Snapshot ist eine
 * KOPIE, nie die Wahrheit: Refresh-Fehler werden geschluckt, der alte
 * Stand bleibt dann einfach stehen.
 */

import { NetworkError, api } from '@/lib/api';
import { mapWithConcurrency } from '@/lib/concurrency';
import type { MeasuringPointRead, RegisterStateRead } from '@/lib/types';
import type { MasterDataSnapshot } from './db';
import { getOfflineDb } from './db';

const STATE_FETCH_CONCURRENCY = 5;

/**
 * Snapshot neu aufbauen (best-effort, fire-and-forget-tauglich).
 * Fehler — auch Netzfehler — werden bewusst geschluckt.
 */
export async function refreshMasterDataSnapshot(userId: number): Promise<void> {
  try {
    const previous = await loadMasterDataSnapshot(userId);
    const { data: points, fromCache } =
      await api.getWithMeta<MeasuringPointRead[]>('/measuring-points');
    // Alte Daten nicht mit neuem Datum abspeichern.
    if (fromCache) return;
    const stateLists = await mapWithConcurrency(
      points,
      (mp) =>
        api.get<RegisterStateRead[]>(`/measuring-points/${mp.id}/state`).catch((err: unknown) => {
          // Netz weg: abbrechen, damit der vollständige alte Stand (samt
          // seinem Datum) stehen bleibt statt eines halben neuen.
          if (previous && err instanceof NetworkError) throw err;
          return previous?.statesByMpId[mp.id] ?? [];
        }),
      STATE_FETCH_CONCURRENCY,
    );
    const statesByMpId: Record<number, RegisterStateRead[]> = {};
    points.forEach((mp, index) => {
      statesByMpId[mp.id] = stateLists[index] ?? [];
    });

    const snapshot: MasterDataSnapshot = {
      userId,
      fetchedAt: new Date().toISOString(),
      points,
      statesByMpId,
    };
    const db = await getOfflineDb();
    await db.put('master-data', snapshot);
  } catch {
    /* Snapshot ist Komfort — alter Stand bleibt gültig. */
  }
}

/** Snapshot gilt so lange als frisch — danach beim App-Start neu laden. */
export const SNAPSHOT_MAX_AGE_MS = 60 * 60 * 1000;

/**
 * Refresh nur bei fehlendem oder überaltertem Snapshot — deckt den Fall
 * „lange nur online gearbeitet (Queue leer, kein Sync-Lauf)" ab, in dem
 * der Nach-Sync-Refresh nie feuert.
 */
export async function refreshMasterDataSnapshotIfStale(
  userId: number,
  maxAgeMs: number = SNAPSHOT_MAX_AGE_MS,
): Promise<void> {
  const snapshot = await loadMasterDataSnapshot(userId);
  if (snapshot) {
    const age = Date.now() - Date.parse(snapshot.fetchedAt);
    if (Number.isFinite(age) && age < maxAgeMs) return;
  }
  await refreshMasterDataSnapshot(userId);
}

/**
 * Snapshot NUR für den passenden User laden — Messstellen sind per Recorder
 * berechtigungsgefiltert, fremde Snapshots dürfen nie angezeigt werden.
 */
export async function loadMasterDataSnapshot(userId: number): Promise<MasterDataSnapshot | null> {
  try {
    const db = await getOfflineDb();
    const snapshot = await db.get('master-data', userId);
    return snapshot ?? null;
  } catch {
    return null;
  }
}
