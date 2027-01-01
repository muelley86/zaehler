/**
 * Ziele der Zeilen in Tabelle und Liste. Auf Modulebene, damit die Zeilen der
 * Tabelle nicht bei jeder Eingabe neu zeichnen.
 */

import { columnPath, recordPath } from '@/features/recording/recordAddress';

import type { MonthRow } from './monthTable';

export type RowTarget = Pick<MonthRow, 'mpId' | 'virtual'>;

const pathOr = (path: (mpId: number) => string) => (row: RowTarget) =>
  row.virtual ? `/verrechnung/${row.mpId}` : path(row.mpId);

export const adminHref = pathOr((mpId) => `/admin/messstellen/${mpId}`);
export const readingsHref = pathOr((mpId) => `/erfassungen?mp=${mpId}`);
export const recordHref = pathOr(recordPath);

/** Ab 1200 px: wählt die Messstelle für die Spalte daneben. */
export const columnHref = pathOr(columnPath);

/** Lücke: öffnet das Erfassen mit dem Monat als Vorschlag. */
const gapOr = (path: (mpId: number) => string) => (row: MonthRow) =>
  path(row.mpId) + (row.gapMonth === null ? '' : `&monat=${row.gapMonth}`);

export const gapHref = gapOr(recordPath);
export const columnGapHref = gapOr(columnPath);
