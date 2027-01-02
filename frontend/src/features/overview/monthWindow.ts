/** Monatsfenster der Übersicht, in lokaler Zeit (kein UTC-Parsing). */

import type { DateRange } from '@/lib/dateRange';

export const MONTHS_PER_WINDOW = 12;
/** Mehr Spalten passen am Handy im Hochformat nicht nebeneinander. */
export const MAX_PHONE_MONTHS = 4;

export interface MonthWindow {
  from: string; // 'YYYY-MM-DD'
  to: string;
  months: string[]; // 'YYYY-MM'
}

/** Erster und letzter Monat des Zeitraums; `first` leer = offener Anfang. */
export interface MonthSpan {
  first: string;
  last: string;
}

export interface RangeMonths {
  /** Was geladen wird: volle Monate, mindestens der ganze Zeitraum. `from` leer = offen. */
  range: Pick<MonthWindow, 'from' | 'to'>;
  /** Was die Tabelle zeigt. */
  months: string[];
  /** Was die Summe zählt: auch Monate, die keinen Platz haben. */
  span: MonthSpan;
  /** Für den Jahresblick neben der Tabelle: höchstens ein Jahr, mindestens die gezeigten. */
  loadedMonths: string[];
  /** Der Zeitraum ist länger, gezeigt werden nur seine letzten Monate. */
  isCut: boolean;
}

const pad = (n: number): string => String(n).padStart(2, '0');

export const monthKey = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;

export const dayKey = (d: Date): string => `${monthKey(d)}-${pad(d.getDate())}`;

const monthFmt = new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric' });

/** '2026-12' → „Dezember 2026“. */
export const monthLabel = (month: string): string => monthFmt.format(new Date(`${month}-01T00:00`));

/** `count` volle Monate, der letzte ist `lastMonth` ('YYYY-MM'). */
function windowUntil(lastMonth: string, count: number): MonthWindow {
  const end = new Date(`${lastMonth}-01T00:00`);
  const year = end.getFullYear();
  const start = end.getMonth() - count + 1;
  return {
    from: dayKey(new Date(year, start, 1)),
    to: dayKey(new Date(year, end.getMonth() + 1, 0)),
    months: Array.from({ length: count }, (_, i) => monthKey(new Date(year, start + i, 1))),
  };
}

/** Zwölf Monate bis zum laufenden. */
export const monthWindow = (now: Date): MonthWindow =>
  windowUntil(monthKey(now), MONTHS_PER_WINDOW);

function monthsBetween(first: string, last: string): number {
  const [firstYear, firstMonth] = first.split('-').map(Number);
  const [lastYear, lastMonth] = last.split('-').map(Number);
  return (lastYear! - firstYear!) * 12 + lastMonth! - firstMonth!;
}

/**
 * Die Monate des gewählten Zeitraums, höchstens `max`. Künftige Monate entfallen,
 * solange der Zeitraum schon begonnen hat: Sonst verdrängten sie am Handy die mit Werten.
 */
export function monthsOfRange({ from, to }: DateRange, now: Date, max: number): RangeMonths {
  const current = monthKey(now);
  const chosenEnd = to ? to.slice(0, 7) : current;
  const first = from.slice(0, 7); // leer = offener Anfang
  const last = chosenEnd > current && first <= current ? current : chosenEnd;
  const length = first ? Math.max(1, monthsBetween(first, last) + 1) : Infinity;
  const shown = windowUntil(last, Math.min(length, max));
  const usual = monthWindow(now);
  const start = length === 1 ? last : first;
  // Das laufende Fenster ist für die Zahl in der Leiste ohnehin geladen.
  const isLoaded = start >= usual.months[0]! && last <= current;
  return {
    range: isLoaded ? usual : { from: start && `${start}-01`, to: shown.to },
    months: shown.months,
    span: { first: start, last },
    loadedMonths: isLoaded ? usual.months : shown.months,
    isCut: length > max,
  };
}
