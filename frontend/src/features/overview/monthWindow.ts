/** Monatsfenster der Übersicht, in lokaler Zeit (kein UTC-Parsing). */

export const MONTHS_PER_WINDOW = 12;
export const MONTHS_PER_PHONE_PAGE = 4;

export interface MonthWindow {
  from: string; // 'YYYY-MM-DD'
  to: string;
  months: string[]; // 'YYYY-MM'
}

const pad = (n: number): string => String(n).padStart(2, '0');

export const monthKey = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;

export const dayKey = (d: Date): string => `${monthKey(d)}-${pad(d.getDate())}`;

const monthFmt = new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric' });

/** '2026-12' → „Dezember 2026“. */
export const monthLabel = (month: string): string => monthFmt.format(new Date(`${month}-01T00:00`));

/** Zwölf Monate; `endOffset` 0 endet im laufenden Monat, -12 ein Jahr davor. */
export function monthWindow(now: Date, endOffset = 0): MonthWindow {
  const year = now.getFullYear();
  const end = now.getMonth() + endOffset;
  const start = end - MONTHS_PER_WINDOW + 1;
  return {
    from: dayKey(new Date(year, start, 1)),
    to: dayKey(new Date(year, end + 1, 0)),
    months: Array.from({ length: MONTHS_PER_WINDOW }, (_, i) =>
      monthKey(new Date(year, start + i, 1)),
    ),
  };
}

/** Handy: je Seite vier Spalten eines Fensters, Seite 0 = die jüngsten vier Monate. */
export function phonePage(page: number): { endOffset: number; start: number; end: number } {
  const pagesPerWindow = MONTHS_PER_WINDOW / MONTHS_PER_PHONE_PAGE;
  const start = MONTHS_PER_WINDOW - MONTHS_PER_PHONE_PAGE * ((page % pagesPerWindow) + 1);
  return {
    // `0 -` statt Vorzeichen: sonst käme für das erste Fenster -0 heraus.
    endOffset: 0 - MONTHS_PER_WINDOW * Math.floor(page / pagesPerWindow),
    start,
    end: start + MONTHS_PER_PHONE_PAGE,
  };
}
