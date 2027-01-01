/**
 * Rundgang: Reihenfolge und Stand der fälligen Messstellen. Er liegt neben den
 * Entwürfen im `sessionStorage` und gilt wie sie nur am selben Tag.
 */

import { todayIso } from '@/lib/format';

import { isObject, readSession, writeSession } from './recordDraft';

export type RoundStatus = 'open' | 'saved' | 'skipped';

export interface Round {
  order: number[];
  status: Record<number, RoundStatus>;
  /** Nach „Rückgängig“ wieder offen, solange die Übersicht das Löschen nicht kennt. */
  reopened: number[];
  /** Je weiterem Erfassen einer schon gespeicherten Messstelle ein Eintrag. */
  repeats: number[];
}

export function startRound(mpIds: number[]): Round {
  const order = [...new Set(mpIds)];
  const status = Object.fromEntries(order.map((id) => [id, 'open' as const]));
  return { order, status, reopened: [], repeats: [] };
}

/** Ab der Stelle danach, dann von vorn. */
export function nextOpen(
  { order, status }: Pick<Round, 'order' | 'status'>,
  after: number | null,
): number | null {
  const start = after === null ? 0 : order.indexOf(after) + 1;
  const fromThere = [...order.slice(start), ...order.slice(0, start)];
  return fromThere.find((id) => status[id] === 'open') ?? null;
}

export function countRound({ order, status }: Round): Record<RoundStatus, number> {
  const count = (wanted: RoundStatus) => order.filter((id) => status[id] === wanted).length;
  return { open: count('open'), saved: count('saved'), skipped: count('skipped') };
}

/** „2 von 7“ bzw. der Hinweis, dass die Messstelle nicht zum Rundgang gehört. */
export function roundPosition(round: Round, mpId: number): string {
  const index = round.order.indexOf(mpId);
  return index < 0
    ? `Außer der Reihe, noch ${countRound(round).open} offen`
    : `${index + 1} von ${round.order.length}`;
}

export function markRound(round: Round, mpId: number, status: RoundStatus): Round {
  const before = round.status[mpId];
  if (before === undefined) return round;
  const others = round.reopened.filter((id) => id !== mpId);
  return {
    ...round,
    status: { ...round.status, [mpId]: status },
    reopened: before === 'saved' && status === 'open' ? [...others, mpId] : others,
  };
}

export function retrySkipped(round: Round): Round {
  return round.order
    .filter((id) => round.status[id] === 'skipped')
    .reduce((result, id) => markRound(result, id, 'open'), round);
}

/** Offene, die nicht mehr fällig oder sichtbar sind, entfallen. */
export function reconcileRound(round: Round, dueIds: ReadonlySet<number>): Round {
  const order = round.order.filter((id) => round.status[id] !== 'open' || dueIds.has(id));
  return {
    order,
    status: Object.fromEntries(order.map((id) => [id, round.status[id] ?? 'open'])),
    reopened: round.reopened.filter((id) => dueIds.has(id)),
    repeats: round.repeats,
  };
}

/**
 * Abgleich beim Weitergehen. `due` ist `null`, solange es keine Übersicht gibt;
 * dann entfällt nur, was nicht mehr ablesbar ist.
 */
export function settleRound(
  round: Round,
  readable: ReadonlySet<number>,
  due: ReadonlySet<number> | null,
): Round {
  if (due === null) return reconcileRound(round, readable);
  const kept = [...due, ...round.reopened].filter((id) => readable.has(id));
  const settled = reconcileRound(round, new Set(kept));
  // Die Übersicht kennt das Löschen jetzt: Ab hier gilt wieder sie.
  return { ...settled, reopened: settled.reopened.filter((id) => !due.has(id)) };
}

const isStatus = (value: unknown): value is RoundStatus =>
  value === 'open' || value === 'saved' || value === 'skipped';

const isId = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0;

/** Gelesenes prüfen; Unvollständiges ergibt `null`. */
export function parseRound(value: unknown): Round | null {
  if (!isObject(value)) return null;
  const { order, status, reopened, repeats } = value;
  const ids = (list: unknown) => (Array.isArray(list) ? list.filter(isId) : []);
  if (!Array.isArray(order) || !order.every(isId) || !isObject(status)) return null;
  const known: Record<number, RoundStatus> = {};
  for (const id of order) {
    const entry = status[id];
    if (!isStatus(entry)) return null;
    known[id] = entry;
  }
  return { order, status: known, reopened: ids(reopened), repeats: ids(repeats) };
}

const listeners = new Set<() => void>();

export function subscribeRound(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function readRound(userId: number): Round | null {
  const { round } = readSession(userId);
  return isObject(round) && round['day'] === todayIso() ? parseRound(round) : null;
}

export function writeRound(userId: number, round: Round | null): void {
  const { round: _previous, ...others } = readSession(userId);
  writeSession(
    userId,
    round === null ? others : { ...others, round: { day: todayIso(), ...round } },
  );
  for (const listener of listeners) listener();
}

/**
 * Alles einer Messstelle ist gesichert. Gilt auch ohne Ansicht, etwa wenn sie
 * während des Speicherns übersprungen wurde.
 */
export function markSaved(userId: number, mpId: number): void {
  const round = readRound(userId);
  if (round?.status[mpId] === undefined) return;
  const again = round.status[mpId] === 'saved';
  writeRound(
    userId,
    again ? { ...round, repeats: [...round.repeats, mpId] } : markRound(round, mpId, 'saved'),
  );
}

/** Ein Erfassen ist zurückgenommen. Offen ist sie erst wieder, wenn keines mehr bleibt. */
export function undoSaved(userId: number, mpId: number): void {
  const round = readRound(userId);
  if (round?.status[mpId] !== 'saved') return;
  const at = round.repeats.indexOf(mpId);
  writeRound(
    userId,
    at < 0
      ? markRound(round, mpId, 'open')
      : { ...round, repeats: round.repeats.filter((_, index) => index !== at) },
  );
}
