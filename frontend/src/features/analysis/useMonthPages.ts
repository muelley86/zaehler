/** Blättern in der Monatstabelle: am Handy um vier, ab 768 px um zwölf Monate. */

import { useMemo, useState } from 'react';

import {
  MONTHS_PER_PHONE_PAGE,
  MONTHS_PER_WINDOW,
  monthKey,
  monthWindow,
  phonePage,
  type MonthWindow,
} from '@/features/overview/monthWindow';
import { useIsDesktop } from '@/lib/useMediaQuery';

export interface MonthPages {
  /** Geladen wird immer ein ganzes Fenster. */
  range: MonthWindow;
  /** Davon gezeigt; stabil, solange sich die Seite nicht ändert. */
  months: string[];
  isLatest: boolean;
  older: () => void;
  newer: () => void;
}

export function useMonthPages(): MonthPages {
  const step = useIsDesktop() ? MONTHS_PER_WINDOW : MONTHS_PER_PHONE_PAGE;
  const [wantedBack, setWantedBack] = useState(0);
  // Nach dem Drehen des Geräts auf die Seite, in der die gewählten Monate liegen.
  const back = wantedBack - (wantedBack % step);
  const currentMonth = monthKey(new Date());

  return useMemo(() => {
    const page =
      step === MONTHS_PER_WINDOW
        ? { endOffset: 0 - back, start: 0, end: MONTHS_PER_WINDOW }
        : phonePage(back / step);
    const range = monthWindow(new Date(`${currentMonth}-01T00:00`), page.endOffset);
    return {
      range,
      months: range.months.slice(page.start, page.end),
      isLatest: back === 0,
      older: () => setWantedBack(back + step),
      newer: () => setWantedBack(Math.max(0, back - step)),
    };
  }, [step, back, currentMonth]);
}
