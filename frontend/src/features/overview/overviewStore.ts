/**
 * Gemeinsamer Speicher der Übersichtsdaten: je Monatsfenster die Serverantwort
 * (höchstens `MAX_WINDOWS`), daneben die noch nicht übertragenen Stände. Diese
 * werden erst beim Lesen darübergelegt (`useOverview`), damit ein
 * zurückgenommener Eintrag sofort wieder fällig ist.
 */

import { NetworkError, api, errorMessage } from '@/lib/api';
import { loadMasterDataSnapshot } from '@/lib/offline/masterData';
import { latestPendingByRegister } from '@/lib/offline/outbox';
import { SYNCED_EVENT } from '@/lib/offline/syncEngine';
import type { DashboardResponse, DashboardVirtualMeasuringPoint, Me } from '@/lib/types';

import type { OverviewItem } from './monthTable';
import type { MonthWindow } from './monthWindow';
import { itemsFromSnapshot, mpIdByRegister } from './snapshotItems';

type Range = Pick<MonthWindow, 'from' | 'to'>;
type User = Pick<Me, 'id' | 'role'>;

export interface OverviewEntry {
  items: OverviewItem[] | null;
  virtualItems: DashboardVirtualMeasuringPoint[];
  partial: boolean;
  servedAt: Date | null;
  fromCache: boolean;
  snapshotOnly: boolean;
  refreshing: boolean;
  error: string | null;
  /** 0 = veraltet, beim nächsten Einhängen neu laden. */
  fetchedAt: number;
}

export const EMPTY_ENTRY: OverviewEntry = {
  items: null,
  virtualItems: [],
  partial: false,
  servedAt: null,
  fromCache: false,
  snapshotOnly: false,
  refreshing: false,
  error: null,
  fetchedAt: 0,
};

const MAX_WINDOWS = 3;
const FRESH_MS = 30_000;
const LOAD_ERROR = 'Konnte Daten nicht laden.';

/** Einfüge-Reihenfolge = zuletzt benutzt am Ende. */
const entries = new Map<string, OverviewEntry>();
const mounted = new Map<string, { range: Range; count: number }>();
const inflight = new Map<string, Promise<void>>();
/** Jüngste Anfrage je Fenster; nur sie darf schreiben. */
const latest = new Map<string, number>();
const listeners = new Set<() => void>();
let user: User | null = null;
let pending: ReadonlyMap<number, string> = new Map();
let sequence = 0;
let pendingSequence = 0;

const keyOf = ({ from, to }: Range): string => `${from}|${to}`;

function emit(): void {
  for (const listener of listeners) listener();
}

export function subscribeOverview(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const readEntry = (range: Range): OverviewEntry | undefined => entries.get(keyOf(range));

/** Messstelle → Zeitpunkt des jüngsten offenen Standes. */
export const readPending = (): ReadonlyMap<number, string> => pending;

function write(key: string, entry: OverviewEntry): void {
  entries.delete(key);
  entries.set(key, entry);
  for (const other of entries.keys()) {
    if (entries.size <= MAX_WINDOWS) break;
    // Angezeigte Fenster bleiben, etwa das der Zahl in der Leiste.
    if (!mounted.has(other)) entries.delete(other);
  }
  emit();
}

async function pendingByMp(userId: number): Promise<Map<number, string>> {
  const byRegister = await latestPendingByRegister(userId);
  const result = new Map<number, string>();
  if (byRegister.size === 0) return result;
  const snapshot = await loadMasterDataSnapshot(userId);
  if (!snapshot) return result;
  const mpIds = mpIdByRegister(snapshot);
  for (const [registerId, { readingAt }] of byRegister) {
    const mpId = mpIds.get(registerId);
    if (mpId === undefined) continue;
    const known = result.get(mpId);
    if (known === undefined || Date.parse(readingAt) > Date.parse(known)) {
      result.set(mpId, readingAt);
    }
  }
  return result;
}

async function reloadPending(): Promise<void> {
  if (user === null) return;
  const request = ++pendingSequence;
  let next: Map<number, string>;
  try {
    next = await pendingByMp(user.id);
  } catch {
    return; // IndexedDB nicht verfügbar: dann kein Overlay.
  }
  if (request !== pendingSequence) return;
  pending = next;
  emit();
}

async function fromServer({ from, to }: Range): Promise<OverviewEntry> {
  const params = new URLSearchParams({ granularity: 'month', from_at: from, to_at: to });
  const { data, servedAt, fromCache } = await api.getWithMeta<DashboardResponse>(
    `/dashboard?${params}`,
  );
  return {
    ...EMPTY_ENTRY,
    items: data.items.map((item) => ({ ...item, pending_reading_at: null })),
    virtualItems: data.virtual_items ?? [],
    partial: data.partial,
    servedAt,
    fromCache,
    fetchedAt: Date.now(),
  };
}

async function fromSnapshot({ id, role }: User): Promise<OverviewEntry | null> {
  const snapshot = await loadMasterDataSnapshot(id);
  if (!snapshot) return null;
  return {
    ...EMPTY_ENTRY,
    items: itemsFromSnapshot(snapshot),
    partial: role !== 'admin',
    servedAt: new Date(snapshot.fetchedAt),
    fromCache: true,
    snapshotOnly: true,
  };
}

/** Lehnt nie ab: Ein Fehler steht im Eintrag, die alten Zahlen bleiben. */
async function fetchEntry(range: Range, previous: OverviewEntry): Promise<OverviewEntry> {
  try {
    return await fromServer(range);
  } catch (err) {
    const noServerData = previous.items === null || previous.snapshotOnly;
    if (err instanceof NetworkError && noServerData && user !== null) {
      const fallback = await fromSnapshot(user);
      if (fallback) return fallback;
    }
    return { ...previous, refreshing: false, error: errorMessage(err, LOAD_ERROR), fetchedAt: 0 };
  }
}

/** Gleichzeitige Anfragen werden zusammengelegt, außer `force` verlangt eine neue. */
export function loadOverview(range: Range, force = false): Promise<void> {
  const key = keyOf(range);
  const running = inflight.get(key);
  if (running && !force) return running;
  const id = ++sequence;
  latest.set(key, id);
  const previous = entries.get(key) ?? EMPTY_ENTRY;
  write(key, { ...previous, refreshing: true, error: null });
  const request = fetchEntry(range, previous).then((next) => {
    if (latest.get(key) !== id) return;
    inflight.delete(key);
    write(key, next);
  });
  inflight.set(key, request);
  return request;
}

/** Meldet ein angezeigtes Fenster an und lädt, was fehlt oder alt ist. */
export function watchOverview(range: Range, nextUser: User): () => void {
  if (user !== null && user.id !== nextUser.id) clearOverview();
  user = nextUser;
  const key = keyOf(range);
  mounted.set(key, { range, count: (mounted.get(key)?.count ?? 0) + 1 });
  const entry = entries.get(key);
  if (!entry || Date.now() - entry.fetchedAt > FRESH_MS) void loadOverview(range);
  else write(key, entry);
  void reloadPending();
  return () => {
    const watched = mounted.get(key);
    if (!watched) return;
    if (watched.count > 1) mounted.set(key, { ...watched, count: watched.count - 1 });
    else mounted.delete(key);
  };
}

/** Nach Speichern, Rückgängig und Synchronisation. */
export async function refreshOverview(): Promise<void> {
  for (const [key, entry] of entries) {
    const shown = mounted.has(key);
    // Eine laufende Anfrage verdeckter Fenster kennt die Änderung noch nicht.
    if (!shown) {
      latest.delete(key);
      inflight.delete(key);
    }
    entries.set(key, { ...entry, refreshing: shown && entry.refreshing, fetchedAt: 0 });
  }
  const reloads = [...mounted.values()].map(({ range }) => loadOverview(range, true));
  await Promise.all([reloadPending(), ...reloads]);
}

/** Abmelden und Benutzerwechsel: nichts vom Vorgänger behalten. */
export function clearOverview(): void {
  entries.clear();
  inflight.clear();
  latest.clear();
  pending = new Map();
  pendingSequence += 1;
  user = null;
  emit();
}

if (typeof window !== 'undefined') {
  window.addEventListener(SYNCED_EVENT, () => void refreshOverview());
}
