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

import { api } from '@/lib/api';
import type { MeasuringPointRead, MeasuringPointStatesRead } from '@/lib/types';
import type { MasterDataSnapshot } from './db';
import { getOfflineDb } from './db';

/**
 * Snapshot neu aufbauen (best-effort, fire-and-forget-tauglich).
 * Fehler — auch Netzfehler — werden bewusst geschluckt.
 */
export async function refreshMasterDataSnapshot(userId: number): Promise<void> {
  try {
    const { data: points, fromCache } =
      await api.getWithMeta<MeasuringPointRead[]>('/measuring-points');
    // Alte Daten nicht mit neuem Datum abspeichern.
    if (fromCache) return;
    // Scheitert die zweite Anfrage, bleibt der vollständige alte Stand (samt
    // seinem Datum) stehen statt eines halben neuen.
    const states = await api.getWithMeta<MeasuringPointStatesRead[]>('/measuring-points/states');
    if (states.fromCache) return;
    const registersByMpId = new Map(
      states.data.map((entry) => [entry.measuring_point_id, entry.registers]),
    );
    const statesByMpId = Object.fromEntries(
      points.map((mp) => [mp.id, registersByMpId.get(mp.id) ?? []]),
    );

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
