/** Das gewählte Monatsfenster mit seinen Daten, für die Übersicht und „Monate“. */

import { useState } from 'react';

import { useMonthPages, type MonthPages } from './useMonthPages';
import { useOverview, type Overview } from './useOverview';

export interface ShownMonths {
  months: string[];
  overview: Overview;
}

export interface MonthView {
  pages: MonthPages;
  /** Zum gewählten Fenster; noch ohne Messstellen, solange es lädt. */
  overview: Overview;
  /** Was zu sehen ist: Bis ein neues Fenster da ist, bleibt das alte stehen. */
  shown: ShownMonths | null;
}

function useShown(months: string[], overview: Overview): ShownMonths | null {
  const [kept, setKept] = useState<ShownMonths | null>(null);
  // Messstellen ohne Verbräuche ersetzen geladene Monate nicht.
  const isPoorer = overview.pointsOnly && kept !== null && !kept.overview.pointsOnly;
  if (overview.items === null || isPoorer) return kept;
  const shown = { months, overview };
  if (kept?.months !== months || kept.overview.items !== overview.items) setKept(shown);
  return shown;
}

export function useMonthView(): MonthView {
  const pages = useMonthPages();
  const overview = useOverview(pages.range);
  return { pages, overview, shown: useShown(pages.months, overview) };
}
