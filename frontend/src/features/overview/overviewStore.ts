/**
 * Gemeinsamer Speicher der Übersichtsdaten: je Monatsfenster die Serverantwort
 * (höchstens `MAX_WINDOWS`), daneben die Stände aus der Warteschlange. Diese
 * werden erst beim Lesen darübergelegt (`useOverview`), damit ein
 * zurückgenommener Eintrag sofort wieder fällig ist. Übertragene Stände bleiben
 * je Fenster darüber, bis dessen Serverantwort sie kennen muss.
 */

import { NetworkError, api, errorMessage } from '@/lib/api';
import { loadMasterDataSnapshot } from '@/lib/offline/masterData';
import { latestPendingByRegister } from '@/lib/offline/outbox';
import { SYNCED_EVENT, subscribeTransferred } from '@/lib/offline/syncEngine';
import { subscribeWrites } from '@/lib/writeEvents';
import type {
  DashboardResponse,
  DashboardVirtualMeasuringPoint,
  Me,
  MeasuringPointRead,
} from '@/lib/types';

import type { OverviewItem } from './monthTable';
import { dayKey, type MonthWindow } from './monthWindow';
import { itemsFromSnapshot, mpIdByRegister, pointsAsItems } from './snapshotItems';

type Range = Pick<MonthWindow, 'from' | 'to'>;
type User = Pick<Me, 'id' | 'role'>;

export interface OverviewEntry {
  items: OverviewItem[] | null;
  virtualItems: DashboardVirtualMeasuringPoint[];
  partial: boolean;
  servedAt: Date | null;
  fromCache: boolean;
  snapshotOnly: boolean;
  /** Die Übersicht ist gescheitert: nur die Messstellen, `error` nennt den Grund. */
  pointsOnly: boolean;
  refreshing: boolean;
  error: string | null;
  /** Nummer der Anfrage, von der die letzte frische Serverantwort stammt. */
  asOf: number;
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
  pointsOnly: false,
  refreshing: false,
  error: null,
  asOf: 0,
  fetchedAt: 0,
};

const MAX_WINDOWS = 3;
const FRESH_MS = 30_000;
/**
 * Änderungen, von denen die Übersicht abhängt. Notizen zeigt sie nicht. Stände und
 * Lieferungen fehlen hier: Wer sie ändert, ruft `refreshOverview` nach seinem Ablauf auf.
 */
const AFFECTS_OVERVIEW =
  /^\/(measuring-points(?!.*\/notes$)|physical-meters|registers(?!.*\/deliveries$)|virtual-measuring-points|locations|main-locations|owners|suppliers|mieters|imports\/readings\/commit)(\/|$)/;
const LOAD_ERROR = 'Konnte Daten nicht laden.';

/** Einfüge-Reihenfolge = zuletzt benutzt am Ende. */
const entries = new Map<string, OverviewEntry>();
const mounted = new Map<string, { range: Range; count: number }>();
const inflight = new Map<string, Promise<void>>();
/** Jüngste Anfrage je Fenster; nur sie darf schreiben. */
const latest = new Map<string, number>();
const listeners = new Set<() => void>();
let user: User | null = null;

/** `mark`: Nur eine später gestartete Anfrage kennt den übertragenen Stand sicher. */
interface Transfer {
  userId: number;
  registerId: number;
  readingAt: string;
  mark: number;
}

export interface Overlay {
  /** Messstelle → Zeitpunkt des jüngsten Standes in der Warteschlange. */
  queued: ReadonlyMap<number, string>;
  transferred: { mpId: number; readingAt: string; mark: number }[];
}

const NO_OVERLAY: Overlay = { queued: new Map(), transferred: [] };
let transfers: Transfer[] = [];
let overlay = NO_OVERLAY;
let sequence = 0;
let pendingSequence = 0;
/** Zeitpunkt, zu dem alle Ansichten die Fälligkeit bestimmen. */
let moment = new Date();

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

/** Was jetzt gespeichert ist, kennt erst eine später begonnene Anfrage (`asOf` größer). */
export const nextMark = (): number => ++sequence;

export const readOverlay = (): Overlay => overlay;

const isNewDay = (): boolean => dayKey(moment) !== dayKey(new Date());

/** Bleibt dasselbe Objekt bis zur nächsten Antwort oder zum nächsten Tag. */
export function readMoment(): Date {
  if (isNewDay()) moment = new Date();
  return moment;
}

function keepNewest(byMp: Map<number, string>, mpId: number, readingAt: string): void {
  const known = byMp.get(mpId);
  if (known === undefined || Date.parse(readingAt) > Date.parse(known)) byMp.set(mpId, readingAt);
}

/** Messstelle → jüngster Stand, den die Serverzahlen mit `asOf` noch nicht kennen. */
export function pendingFor({ queued, transferred }: Overlay, asOf: number): Map<number, string> {
  const result = new Map(queued);
  for (const { mpId, readingAt, mark } of transferred) {
    if (mark > asOf) keepNewest(result, mpId, readingAt);
  }
  return result;
}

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

async function buildOverlay(userId: number): Promise<Overlay> {
  const byRegister = await latestPendingByRegister(userId);
  const own = transfers.filter((t) => t.userId === userId);
  if (byRegister.size === 0 && own.length === 0) return NO_OVERLAY;
  const snapshot = await loadMasterDataSnapshot(userId);
  if (!snapshot) return NO_OVERLAY;
  const mpIds = mpIdByRegister(snapshot);
  const queued = new Map<number, string>();
  for (const [registerId, { readingAt }] of byRegister) {
    const mpId = mpIds.get(registerId);
    if (mpId !== undefined) keepNewest(queued, mpId, readingAt);
  }
  const transferred = own.flatMap(({ registerId, readingAt, mark }) => {
    const mpId = mpIds.get(registerId);
    return mpId === undefined ? [] : [{ mpId, readingAt, mark }];
  });
  return { queued, transferred };
}

async function reloadOverlay(): Promise<void> {
  if (user === null) return;
  const request = ++pendingSequence;
  let next: Overlay;
  try {
    next = await buildOverlay(user.id);
  } catch {
    return; // IndexedDB nicht verfügbar: dann kein Overlay.
  }
  if (request !== pendingSequence) return;
  overlay = next;
  emit();
}

async function fromServer(
  { from, to }: Range,
  previous: OverviewEntry,
  request: number,
): Promise<OverviewEntry> {
  const params = new URLSearchParams({
    granularity: 'month',
    ...(from ? { from_at: from } : {}), // leer = offener Anfang
    to_at: to,
  });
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
    // Aus dem Zwischenspeicher: nicht frisch, beim nächsten Einhängen neu versuchen.
    asOf: fromCache ? previous.asOf : request,
    fetchedAt: fromCache ? 0 : Date.now(),
  };
}

async function fromSnapshot({ id, role }: User): Promise<OverviewEntry | null> {
  const snapshot = await loadMasterDataSnapshot(id);
  if (!snapshot) return null;
  return {
    ...EMPTY_ENTRY,
    items: itemsFromSnapshot(snapshot),
    // Wie das Backend: nur Erfasser sehen nicht alle Messstellen.
    partial: role === 'recorder',
    servedAt: new Date(snapshot.fetchedAt),
    fromCache: true,
    snapshotOnly: true,
  };
}

/** Antwortet `/dashboard` nicht und gibt es kein Abbild, lässt sich mit der Liste der Messstellen weiter erfassen. */
async function fromPoints({ role }: User, request: number): Promise<OverviewEntry | null> {
  try {
    const { data, servedAt, fromCache } =
      await api.getWithMeta<MeasuringPointRead[]>('/measuring-points');
    return {
      ...EMPTY_ENTRY,
      items: pointsAsItems(data),
      partial: role === 'recorder',
      servedAt,
      fromCache,
      pointsOnly: true,
      asOf: fromCache ? 0 : request,
    };
  } catch {
    return null; // Gemeldet wird der Fehler der Übersicht.
  }
}

/** Lehnt nie ab: Ein Fehler steht im Eintrag, die alten Zahlen bleiben. */
async function fetchEntry(
  range: Range,
  previous: OverviewEntry,
  request: number,
): Promise<OverviewEntry> {
  try {
    return await fromServer(range, previous, request);
  } catch (err) {
    const error = errorMessage(err, LOAD_ERROR);
    const noServerData = previous.items === null || previous.snapshotOnly || previous.pointsOnly;
    const current = user;
    if (noServerData && current !== null) {
      const snapshot = err instanceof NetworkError ? await fromSnapshot(current) : null;
      // Ohne Netz erwartet: Das Abbild trägt, seinen Stand nennt die Seite.
      if (snapshot) return snapshot;
      const points = await fromPoints(current, request);
      if (points) return { ...points, error };
    }
    return { ...previous, refreshing: false, error, fetchedAt: 0 };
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
  // Ohne Verbräuche gilt die Meldung weiter, bis wieder welche da sind.
  const error = previous.pointsOnly ? previous.error : null;
  write(key, { ...previous, refreshing: true, error });
  const request = fetchEntry(range, previous, id).then((next) => {
    if (latest.get(key) !== id) return;
    inflight.delete(key);
    moment = new Date();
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
  void reloadOverlay();
  return () => {
    const watched = mounted.get(key);
    if (!watched) return;
    if (watched.count > 1) mounted.set(key, { ...watched, count: watched.count - 1 });
    else mounted.delete(key);
  };
}

/** Nach Speichern, Rückgängig, Synchronisation und Änderungen in der Verwaltung. */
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
  await Promise.all([reloadOverlay(), ...reloads]);
}

/** Abmelden und Benutzerwechsel: nichts vom Vorgänger behalten. */
export function clearOverview(): void {
  entries.clear();
  inflight.clear();
  latest.clear();
  transfers = [];
  overlay = NO_OVERLAY;
  pendingSequence += 1;
  user = null;
  emit();
}

subscribeTransferred(({ userId, registerId, readingAt }) => {
  transfers = [...transfers, { userId, registerId, readingAt, mark: ++sequence }];
});

subscribeWrites((path) => {
  if (AFFECTS_OVERVIEW.test(path)) void refreshOverview();
});

if (typeof window !== 'undefined') {
  window.addEventListener(SYNCED_EVENT, () => void refreshOverview());
  // Über Nacht offen: Erst beim Hinsehen muss die Fälligkeit wieder stimmen.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && isNewDay()) emit();
  });
}
