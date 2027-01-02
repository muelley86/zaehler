/**
 * Zuletzt gespeicherte Messstellen. Die Übersicht kennt einen Stand erst, wenn sie
 * nach ihm geladen wurde; bis dahin gilt er von hier, auch ohne sichtbares Formular.
 */

import { nextMark } from '@/features/overview/overviewStore';
import { todayIso } from '@/lib/format';

interface Mark {
  userId: number | null;
  mpId: number;
  day: string;
  /** Anfragen mit höherer Nummer kennen den Stand. */
  mark: number;
}

let marks: Mark[] = [];
const listeners = new Set<() => void>();

function replaceMarks(next: Mark[]): void {
  marks = next;
  for (const listener of listeners) listener();
}

export function subscribeStored(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const without = (userId: number | null, mpId: number): Mark[] =>
  marks.filter((known) => known.userId !== userId || known.mpId !== mpId);

/** Vor dem Neuladen der Übersicht aufrufen, sonst kennt sie den Stand scheinbar nicht. */
export function markStored(userId: number, mpId: number): void {
  replaceMarks([...without(userId, mpId), { userId, mpId, day: todayIso(), mark: nextMark() }]);
}

/** Nach „Rückgängig“ gilt wieder die Übersicht. */
export const forgetStored = (userId: number | null, mpId: number): void =>
  replaceMarks(without(userId, mpId));

/** Heute gespeicherte Messstellen, die eine Übersicht mit `asOf` noch nicht kennt. */
export const storedSince = (userId: number | null, asOf: number): number[] =>
  marks
    .filter((known) => known.userId === userId && known.mark > asOf && known.day === todayIso())
    .map(({ mpId }) => mpId);

/** Abmelden; `null` vergisst alle. */
export const clearStored = (userId: number | null): void =>
  replaceMarks(userId === null ? [] : marks.filter((known) => known.userId !== userId));
