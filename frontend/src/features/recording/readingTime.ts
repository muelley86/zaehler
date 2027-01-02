/** Regeln für den Ablesezeitpunkt: „jetzt“, eigene Eingabe oder Monatsende. */

import { formatDateDe, formatDateTimeDe, nowForInput } from '@/lib/format';

import type { ReadingTime } from './recordDraft';

/** datetime-local-String für den letzten Tag des Monats "YYYY-MM" um 23:59:59 lokal
 * (Monatsende = Ende des Tages, konsistent mit der App-„Periodenende"-Konvention).
 * 23:59:59 ist nicht Mitternacht -> keine Mitternacht-Normalisierung; das lokale
 * Datum bleibt über _local_date in jeder Zeitzone stabil. */
function monthEndInput(month: string): string {
  const [y, m] = month.split('-').map(Number);
  if (!y || !m) return '';
  const lastDay = new Date(y, m, 0).getDate(); // Tag 0 des Folgemonats = Monatsletzter
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${y}-${pad(m)}-${pad(lastDay)}T23:59:59`;
}

/** Letzter abgeschlossener Monat "YYYY-MM" — Vorbelegung und Obergrenze für
 * Monatsenden (ein laufender Monat endet in der Zukunft, das lehnt der Server ab). */
export function lastCompletedMonth(): string {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export const isCompletedMonth = (month: string): boolean =>
  /^\d{4}-(0[1-9]|1[0-2])$/.test(month) && month <= lastCompletedMonth();

/** Gleiche Toleranz wie der Server (`_FUTURE_TOLERANCE` in schemas/reading.py). */
const FUTURE_TOLERANCE_MS = 5 * 60 * 1000;

/** Zeitpunkt als datetime-local-String; „jetzt“ ist der Augenblick des Aufrufs. */
export function readingInput(time: ReadingTime): string {
  if (time.kind === 'monthEnd') return monthEndInput(time.month);
  return time.kind === 'at' ? time.input : nowForInput();
}

/** Zeitpunkt zum Vergleichen; ungültig, solange das Datum fehlt. */
export const readingDate = (time: ReadingTime): Date =>
  time.kind === 'now' ? new Date() : new Date(readingInput(time));

/** Prüft den Zeitpunkt vor dem Absenden — offline würde ein Eintrag in der
 * Zukunft sonst erst beim Synchronisieren abgelehnt. */
export function readingTimeError(time: ReadingTime): string | null {
  if (time.kind === 'monthEnd') {
    return isCompletedMonth(time.month)
      ? null
      : 'Bitte einen abgeschlossenen Monat wählen (JJJJ-MM).';
  }
  const at = readingDate(time).getTime();
  if (Number.isNaN(at)) return 'Bitte Datum und Uhrzeit der Ablesung angeben.';
  return at > Date.now() + FUTURE_TOLERANCE_MS
    ? 'Das Ablesedatum darf nicht in der Zukunft liegen.'
    : null;
}

/** Kurztext für die zugeklappte Zeile. */
export function readingTimeLabel(time: ReadingTime): string {
  if (time.kind === 'now') return 'Jetzt';
  if (time.kind === 'at') return formatDateTimeDe(time.input) || 'Datum fehlt';
  return isCompletedMonth(time.month)
    ? `Monatsende ${formatDateDe(monthEndInput(time.month))}`
    : 'Monat fehlt';
}
