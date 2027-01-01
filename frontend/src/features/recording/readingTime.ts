/** Regeln für den Ablesezeitpunkt: „jetzt“, eigene Eingabe oder Monatsende. */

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
 * historische Monatswerte (ein laufender Monat endet in der Zukunft, das lehnt
 * der Server ab). */
export function lastCompletedMonth(): string {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** Gleiche Toleranz wie der Server (`_FUTURE_TOLERANCE` in schemas/reading.py). */
const FUTURE_TOLERANCE_MS = 5 * 60 * 1000;

/** Zeitpunkt als datetime-local-String; „jetzt“ ist der angezeigte `openedAt`. */
export function readingInput(time: ReadingTime, openedAt: string): string {
  if (time.kind === 'monthEnd') return monthEndInput(time.month);
  return time.kind === 'at' ? time.input : openedAt;
}

/** Prüft den Zeitpunkt vor dem Absenden — offline würde ein Eintrag in der
 * Zukunft sonst erst beim Synchronisieren abgelehnt. */
export function readingTimeError(time: ReadingTime, openedAt: string): string | null {
  if (time.kind === 'monthEnd') {
    const valid = /^\d{4}-\d{2}$/.test(time.month);
    return valid && time.month <= lastCompletedMonth()
      ? null
      : 'Bitte einen abgeschlossenen Monat wählen (JJJJ-MM).';
  }
  const at = new Date(readingInput(time, openedAt)).getTime();
  return at > Date.now() + FUTURE_TOLERANCE_MS
    ? 'Das Ablesedatum darf nicht in der Zukunft liegen.'
    : null;
}
