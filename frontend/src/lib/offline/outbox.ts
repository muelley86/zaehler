/**
 * Outbox — CRUD über den offline erfassten Zählerständen (kein React).
 *
 * Ein Queue-Item pro Register-POST, gruppiert per `groupId`; Fotos hängen
 * an der Gruppe und werden erst nach erfolgreichem Sync des jeweiligen
 * Readings hochgeladen (Foto-Upload braucht die Server-ID). UI-Schichten
 * hören über `subscribeOutbox` auf Änderungen (Badge-Zähler etc.).
 */

import type { OfflineDB, OutboxPhoto, OutboxReading, OutboxStatus } from './db';
import { getOfflineDb } from './db';

const OPEN_STATUSES: readonly OutboxStatus[] = [
  'pending',
  'photos_pending',
  'conflict_warning',
  'conflict_duplicate',
  'photo_error',
  'error',
];

type OutboxListener = () => void;
const listeners = new Set<OutboxListener>();

function notifyChanged(): void {
  for (const listener of listeners) listener();
}

/** Nach jeder Outbox-Mutation aufgerufen; Rückgabe: unsubscribe. */
export function subscribeOutbox(listener: OutboxListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export interface EnqueueReadingInput {
  registerId: number;
  mpName: string;
  registerLabel: string;
  registerUnit: string;
  obisCode: string;
  value: string;
  readingAt: string;
  note: string | null;
  /** Siehe `OutboxReading`. */
  maybeArrived?: boolean;
}

export interface EnqueuePhotoInput {
  blob: Blob;
  gpsLat: number | null;
  gpsLon: number | null;
}

export interface EnqueueResult {
  /** true, wenn Fotos wegen Speicher-Quota NICHT gesichert werden konnten. */
  photosDropped: boolean;
  /** Kennungen der angelegten Items, Reihenfolge wie `readings`. */
  itemIds: string[];
}

/**
 * Ein kompletter Offline-Submit: N Readings (ein Item je Register) + die
 * gemeinsamen Fotos der Gruppe. Bei Quota-Fehlern beim Foto-Put werden die
 * Readings trotzdem gesichert (Werte sind wichtiger als Fotos).
 */
export async function enqueueGroup(input: {
  userId: number;
  readings: EnqueueReadingInput[];
  photos: EnqueuePhotoInput[];
}): Promise<EnqueueResult> {
  const db = await getOfflineDb();
  const groupId = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const itemIds: string[] = [];

  const tx = db.transaction('outbox-readings', 'readwrite');
  for (const reading of input.readings) {
    const item: OutboxReading = {
      id: crypto.randomUUID(),
      groupId,
      userId: input.userId,
      registerId: reading.registerId,
      mpName: reading.mpName,
      registerLabel: reading.registerLabel,
      registerUnit: reading.registerUnit,
      obisCode: reading.obisCode,
      value: reading.value,
      readingAt: reading.readingAt,
      note: reading.note,
      acknowledgeWarnings: false,
      status: 'pending',
      problem: null,
      serverId: null,
      uploadedPhotoIds: [],
      attempts: 0,
      ...(reading.maybeArrived ? { maybeArrived: true } : {}),
      lastError: null,
      createdAt,
    };
    await tx.store.put(item);
    itemIds.push(item.id);
  }
  await tx.done;

  let photosDropped = false;
  if (input.photos.length > 0) {
    try {
      const photoTx = db.transaction('outbox-photos', 'readwrite');
      for (const photo of input.photos) {
        const record: OutboxPhoto = {
          id: crypto.randomUUID(),
          groupId,
          blob: photo.blob,
          gpsLat: photo.gpsLat,
          gpsLon: photo.gpsLon,
          createdAt,
        };
        await photoTx.store.put(record);
      }
      await photoTx.done;
    } catch {
      // Typisch QuotaExceededError — Readings bleiben gesichert, nur die
      // Fotos entfallen; der Aufrufer zeigt eine Warnung.
      photosDropped = true;
    }
  }

  notifyChanged();
  return { photosDropped, itemIds };
}

/** Alle Items des Users, sortiert nach readingAt asc, dann createdAt asc. */
export async function listItems(userId: number): Promise<OutboxReading[]> {
  const db = await getOfflineDb();
  const items = await db.getAllFromIndex('outbox-readings', 'by-userId', userId);
  return items.sort(
    (a, b) => a.readingAt.localeCompare(b.readingAt) || a.createdAt.localeCompare(b.createdAt),
  );
}

/** Stati, die ein Auto-Retry sinnvoll erneut versuchen kann — Konflikte
 * und Fehler brauchen dagegen eine Nutzer-Entscheidung auf /sync. */
const RETRYABLE_STATUSES: readonly OutboxStatus[] = ['pending', 'photos_pending'];

export interface OpenSummary {
  count: number;
  /** Teilmenge von count mit Status pending/photos_pending — Auto-Retry-Basis. */
  retryableCount: number;
  /** createdAt des ältesten offenen Items (ISO) — Basis der Alters-Warnung. */
  oldestCreatedAt: string | null;
}

/** Anzahl + ältestes createdAt der offenen Items — Badge und Alters-Warnung. */
export async function openSummary(userId: number): Promise<OpenSummary> {
  const items = await listItems(userId);
  const open = items.filter((item) => OPEN_STATUSES.includes(item.status));
  const retryableCount = open.filter((item) => RETRYABLE_STATUSES.includes(item.status)).length;
  const oldestCreatedAt = open.reduce<string | null>(
    (oldest, item) => (oldest === null || item.createdAt < oldest ? item.createdAt : oldest),
    null,
  );
  return { count: open.length, retryableCount, oldestCreatedAt };
}

/** Anzahl offener (nicht abgeschlossener) Items des Users — Badge-Zähler. */
export async function countOpen(userId: number): Promise<number> {
  return (await openSummary(userId)).count;
}

export interface PendingRegisterValue {
  value: string;
  readingAt: string;
}

/** Werte, die als „letzter bekannter Stand" taugen: noch nicht versucht
 * (pending/photos_pending) oder vom Server bereits akzeptiert (photo_error =
 * Reading gespeichert, nur das Foto fehlt). Vom Server abgelehnte bzw.
 * bestrittene Werte (conflict_*, error) dürfen NICHT überlagern. */
const OVERLAY_STATUSES: readonly OutboxStatus[] = ['pending', 'photos_pending', 'photo_error'];

/**
 * Neuester überlagerungsfähiger Wert je Register (nach readingAt) —
 * überlagert beim Erfassen den Server-„letzten Stand", solange der Sync
 * aussteht.
 */
export async function latestPendingByRegister(
  userId: number,
): Promise<Map<number, PendingRegisterValue>> {
  const items = await listItems(userId); // sortiert nach readingAt aufsteigend
  const map = new Map<number, PendingRegisterValue>();
  for (const item of items) {
    if (!OVERLAY_STATUSES.includes(item.status)) continue;
    map.set(item.registerId, { value: item.value, readingAt: item.readingAt });
  }
  return map;
}

/** Fotos einer Gruppe (für Sync-Upload und Anzeige). */
export async function getGroupPhotos(groupId: string): Promise<OutboxPhoto[]> {
  const db = await getOfflineDb();
  return db.getAllFromIndex('outbox-photos', 'by-groupId', groupId);
}

/** Immutable Patch: liest das Item und schreibt eine neue Kopie zurück. */
export async function updateItem(
  id: string,
  patch: Partial<Omit<OutboxReading, 'id' | 'groupId' | 'userId'>>,
): Promise<void> {
  const db = await getOfflineDb();
  const existing = await db.get('outbox-readings', id);
  if (!existing) return;
  await db.put('outbox-readings', { ...existing, ...patch });
  notifyChanged();
}

/** Eine Transaktion über Einträge und Fotos; darin nur auf IndexedDB warten. */
function removalTransaction(db: OfflineDB) {
  return db.transaction(['outbox-readings', 'outbox-photos'], 'readwrite');
}

/** Items löschen; Fotos gehen erst, wenn kein Item ihrer Gruppe mehr da ist (GC). */
async function removeItems(
  tx: ReturnType<typeof removalTransaction>,
  items: OutboxReading[],
): Promise<void> {
  const readings = tx.objectStore('outbox-readings');
  for (const item of items) await readings.delete(item.id);

  const usedGroups = new Set((await readings.getAll()).map((item) => item.groupId));
  const photos = tx.objectStore('outbox-photos');
  for (const groupId of new Set(items.map((item) => item.groupId))) {
    if (usedGroups.has(groupId)) continue;
    const photoIds = await photos.index('by-groupId').getAllKeys(groupId);
    for (const photoId of photoIds) await photos.delete(photoId);
  }
}

/** Item erfolgreich abgeschlossen: löschen samt verwaister Fotos. */
export async function completeItem(id: string): Promise<void> {
  const tx = removalTransaction(await getOfflineDb());
  const item = await tx.objectStore('outbox-readings').get(id);
  if (item) await removeItems(tx, [item]);
  await tx.done;
  if (item) notifyChanged();
}

export interface WithdrawResult {
  withdrawn: string[];
  /** Davon beim Erfassen schon gesendet: Der Stand kann am Server liegen. */
  maybeArrived: string[];
  tooLate: string[];
  /** Davon noch in der Warteschlange und nicht als angekommen bekannt. */
  waiting: string[];
}

/**
 * Nimmt Items zurück, die noch kein Sync gesendet hat (pending, attempts 0).
 * `tooLate` sind alle übrigen: Schon ein gescheiterter Versuch kann beim Server
 * angekommen sein. Lesen und Löschen in einer Transaktion, sonst sendet ein Sync
 * dazwischen.
 */
export async function withdrawItems(ids: string[]): Promise<WithdrawResult> {
  const tx = removalTransaction(await getOfflineDb());
  const unsent: OutboxReading[] = [];
  const tooLate: string[] = [];
  const waiting: string[] = [];
  for (const id of ids) {
    const item = await tx.objectStore('outbox-readings').get(id);
    if (item?.status === 'pending' && item.attempts === 0) {
      unsent.push(item);
      continue;
    }
    tooLate.push(id);
    if (item?.serverId === null) waiting.push(id);
  }
  await removeItems(tx, unsent);
  await tx.done;
  if (unsent.length > 0) notifyChanged();
  const maybeArrived = unsent.filter((item) => item.maybeArrived).map((item) => item.id);
  return { withdrawn: unsent.map((item) => item.id), maybeArrived, tooLate, waiting };
}

/**
 * Zählt den Sendeversuch; false, wenn der Eintrag weg oder nicht mehr sendbar
 * ist. Lesen und Schreiben in einer Transaktion (siehe `withdrawItems`).
 */
export async function claimItem(id: string): Promise<boolean> {
  const db = await getOfflineDb();
  const tx = db.transaction('outbox-readings', 'readwrite');
  const item = await tx.store.get(id);
  const claimed = item?.status === 'pending';
  if (claimed) await tx.store.put({ ...item, attempts: item.attempts + 1 });
  await tx.done;
  if (claimed) notifyChanged();
  return claimed;
}

/** Konflikt bestätigt: erneut versuchen, diesmal mit acknowledge_warnings. */
export async function acknowledgeConflict(id: string): Promise<void> {
  await updateItem(id, {
    status: 'pending',
    acknowledgeWarnings: true,
    problem: null,
    lastError: null,
    serverErrors: 0,
  });
}

/** Abgelehnter Eintrag: noch einmal senden (z. B. nach behobenem Serverfehler). */
export async function retryItem(id: string): Promise<void> {
  await updateItem(id, { status: 'pending', problem: null, lastError: null, serverErrors: 0 });
}

/** Foto-Fehler: Upload erneut versuchen. */
export async function retryPhotos(id: string): Promise<void> {
  await updateItem(id, { status: 'photos_pending', lastError: null, serverErrors: 0 });
}

/** Foto-Fehler: ohne (restliche) Fotos abschließen. */
export async function completeWithoutPhotos(id: string): Promise<void> {
  await completeItem(id);
}

/** Item verwerfen (Konflikt/Fehler) — wie completeItem inkl. Foto-GC. */
export async function discardItem(id: string): Promise<void> {
  await completeItem(id);
}

/**
 * Logout-Purge: Outbox, Fotos und Stammdaten-Snapshot DIESES Benutzers löschen.
 * Offene Einträge anderer Benutzer am selben Gerät bleiben liegen, bis diese
 * sich wieder anmelden — die Rückfrage beim Abmelden kennt nur die eigenen.
 */
export async function clearUserData(userId: number): Promise<void> {
  const db = await getOfflineDb();
  const tx = db.transaction(['outbox-readings', 'outbox-photos', 'master-data'], 'readwrite');
  const items = await tx.objectStore('outbox-readings').index('by-userId').getAll(userId);
  for (const item of items) await tx.objectStore('outbox-readings').delete(item.id);
  const photoStore = tx.objectStore('outbox-photos');
  for (const groupId of new Set(items.map((item) => item.groupId))) {
    const photoIds = await photoStore.index('by-groupId').getAllKeys(groupId);
    for (const id of photoIds) await photoStore.delete(id);
  }
  await tx.objectStore('master-data').delete(userId);
  await tx.done;
  notifyChanged();
}
