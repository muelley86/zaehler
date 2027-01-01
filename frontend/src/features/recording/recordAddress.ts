/**
 * Adressen der Seite „Erfassen“. `/erfassen` setzt den Rundgang fort oder zeigt die
 * Auswahl, `?mp=7` das Formular, `&monat=2026-12` die angetippte Lücke. `?ansicht=`
 * nennt die Liste neben einem laufenden Rundgang und dessen Abschluss.
 */

import { HOME_PATH, RECORD_PATH } from '@/components/shell/navItems';
import { isMeasuringPointReadable } from '@/lib/readingDue';
import type { MeasuringPointRead } from '@/lib/types';

import { isCompletedMonth } from './readingTime';
import { nextOpen } from './round';
import type { Round } from './round';

const LIST = 'liste';
const SUMMARY = 'abschluss';

export const LIST_PARAMS = `ansicht=${LIST}`;
export const LIST_PATH = `${RECORD_PATH}?${LIST_PARAMS}`;
export const SUMMARY_PATH = `${RECORD_PATH}?ansicht=${SUMMARY}`;
export const recordPath = (mpId: number): string => `${RECORD_PATH}?mp=${mpId}`;
/** Ab 1200 px: dieselbe Messstelle in der Spalte der Übersicht. */
export const columnPath = (mpId: number): string => `${HOME_PATH}?mp=${mpId}`;

const SHARED_PARAMS = ['mp', 'monat', 'token'];

/** Messstelle, Lücke und Code gelten auf der Seite „Erfassen“ und in der Spalte gleich. */
export function samePointOn(path: string, params: URLSearchParams): string {
  const kept = [...params].filter(([name]) => SHARED_PARAMS.includes(name));
  return kept.length > 0 ? `${path}?${new URLSearchParams(kept).toString()}` : path;
}

/** Verlaufseintrag eines Formulars, das aus der Liste geöffnet wurde. */
export const FROM_LIST = { fromList: true };

export const cameFromList = (state: unknown): boolean =>
  typeof state === 'object' && state !== null && 'fromList' in state;

/** Nur ganze positive Zahlen; `abc`, `-1` und `1e3` sind keine Messstelle. */
export function parseMpId(raw: string | null): number | null {
  return raw !== null && /^[1-9]\d{0,9}$/.test(raw) ? Number(raw) : null;
}

/** Nur ein abgeschlossener Monat im Format JJJJ-MM. */
export function parseMonth(raw: string | null): string | null {
  return raw !== null && isCompletedMonth(raw) ? raw : null;
}

export type RecordView =
  | { kind: 'loading' }
  | { kind: 'form'; mp: MeasuringPointRead }
  /** Weiter beim nächsten offenen Zähler des Rundgangs. */
  | { kind: 'resume' }
  | { kind: 'summary'; round: Round }
  | { kind: 'list'; warning: string | null };

interface ViewSource {
  params: URLSearchParams;
  points: MeasuringPointRead[];
  round: Round | null;
  /** Übersicht geladen oder gescheitert; vorher stünde die Liste in falscher Reihenfolge. */
  overviewSettled: boolean;
}

export function warningFor(raw: string, target?: MeasuringPointRead): string {
  if (target) return `Messstelle „${target.name}“ hat keine aktiven Register.`;
  // Nur eine geprüfte Nummer aus der Adresse in den Text übernehmen.
  const id = parseMpId(raw);
  return id === null
    ? 'Der Link nennt keine gültige Messstelle.'
    : `Messstelle mit ID ${id} wurde nicht gefunden.`;
}

export function viewOf({ params, points, round, overviewSettled }: ViewSource): RecordView {
  const raw = params.get('mp');
  const mpId = parseMpId(raw);
  const target = points.find(({ id }) => id === mpId);
  if (target && isMeasuringPointReadable(target)) return { kind: 'form', mp: target };
  if (raw === null && params.has('token')) return { kind: 'loading' };
  if (!overviewSettled) return { kind: 'loading' };

  const active = round !== null && nextOpen(round, null) !== null;
  if (raw !== null) {
    // Gelöscht oder entzogen: Der Rundgang geht ohne Meldung weiter.
    if (active && mpId !== null && round.order.includes(mpId)) return { kind: 'resume' };
    return { kind: 'list', warning: warningFor(raw, target) };
  }
  const wanted = params.get('ansicht');
  if (wanted === SUMMARY && round !== null) return { kind: 'summary', round };
  if (active && wanted !== LIST) return { kind: 'resume' };
  return { kind: 'list', warning: null };
}
