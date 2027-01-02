/** Die Monate des gewählten Zeitraums mit ihren Daten, für die Übersicht und „Monate“. */

import { useMemo, useState } from 'react';

import { useFilterPrefs } from '@/features/prefs/filter-prefs-context';
import { useIsDesktop } from '@/lib/useMediaQuery';

import {
  MAX_PHONE_MONTHS,
  MONTHS_PER_WINDOW,
  monthKey,
  monthsOfRange,
  type RangeMonths,
} from './monthWindow';
import { useNow, useOverview, type Overview } from './useOverview';

export interface ShownMonths {
  months: string[];
  /** Alle geladenen Monate, mindestens die gezeigten: für den Jahresblick neben der Tabelle. */
  loadedMonths: string[];
  isCut: boolean;
  overview: Overview;
}

export interface MonthView {
  /** Die gewählten Monate; gezeigt werden sie erst, wenn sie geladen sind. */
  months: string[];
  /** Zu den gewählten Monaten; noch ohne Messstellen, solange es lädt. */
  overview: Overview;
  /** Was zu sehen ist: Bis neue Monate da sind, bleiben die alten stehen. */
  shown: ShownMonths | null;
}

/** Ohne Monatstabelle gilt das laufende Fenster, gleich welcher Zeitraum gewählt ist. */
const NO_RANGE = { from: '', to: '' };

/** Stabil, solange sich weder Zeitraum noch Monat ändern. */
function useRangeMonths(withTable: boolean): RangeMonths {
  const max = useIsDesktop() ? MONTHS_PER_WINDOW : MAX_PHONE_MONTHS;
  const { dateRange } = useFilterPrefs();
  const { from, to } = withTable ? dateRange : NO_RANGE;
  const currentMonth = monthKey(useNow());
  return useMemo(
    () => monthsOfRange({ from, to }, new Date(`${currentMonth}-01T00:00`), max),
    [from, to, currentMonth, max],
  );
}

function useShown({ range, months, isCut }: RangeMonths, overview: Overview): ShownMonths | null {
  const [kept, setKept] = useState<ShownMonths | null>(null);
  // Messstellen ohne Verbräuche ersetzen geladene Monate nicht.
  const isPoorer = overview.pointsOnly && kept !== null && !kept.overview.pointsOnly;
  if (overview.items === null || isPoorer) return kept;
  const shown = { months, loadedMonths: range.months, isCut, overview };
  if (kept?.months !== months || kept.overview.items !== overview.items) setKept(shown);
  return shown;
}

export function useMonthView(withTable = true): MonthView {
  const chosen = useRangeMonths(withTable);
  const overview = useOverview(chosen.range);
  return { months: chosen.months, overview, shown: useShown(chosen, overview) };
}
