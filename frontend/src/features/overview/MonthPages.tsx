/** Die Monate des gewählten Zeitraums, für die Übersicht und die Ansicht „Monate“. */

import { useMemo, type ReactNode } from 'react';

import { StaleDataHint } from '@/components/StaleDataHint';
import { PageSkeleton } from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import type { DashboardVirtualMeasuringPoint } from '@/lib/types';
import { canRecord } from '@/lib/permissions';

import { buildMonthGroups, type MonthRow, type OverviewItem } from './monthTable';
import type { SelectRow } from './MonthTableRow';
import { MonthTable } from './MonthTableView';
import { monthLabel, MONTHS_PER_WINDOW, type MonthSpan } from './monthWindow';
import { LoadError } from './OverviewParts';
import { columnGapHref, gapHref } from './rowLinks';
import type { MonthView, ShownMonths } from './useMonthView';
import { useOpenPoints } from './useOpenPoints';
import { hasConsumption, useNow } from './useOverview';

/** „Juni bis September 2026“, über den Jahreswechsel mit beiden Jahren. */
function rangeLabel(months: string[]): string {
  const first = months[0];
  const last = months.at(-1);
  return first === undefined || last === undefined ? '' : spanLabel({ first, last });
}

function spanLabel({ first, last }: MonthSpan): string {
  if (first === '') return `alles bis ${monthLabel(last)}`;
  const start = monthLabel(first);
  if (first === last) return start;
  const sameYear = first.slice(0, 4) === last.slice(0, 4);
  return `${sameYear ? start.replace(/ \d+$/, '') : start} bis ${monthLabel(last)}`;
}

/** Alter, Fehler und Platzhalter; darunter der Inhalt, sobald es einen gibt. */
export function MonthViewFrame({ view, children }: { view: MonthView; children: ReactNode }) {
  const { months, overview, shown } = view;
  const { error } = overview;
  const waiting = shown !== null && shown.overview !== overview;
  return (
    <>
      <StaleDataHint
        servedAt={shown?.overview.servedAt ?? null}
        fromCache={shown?.overview.fromCache ?? false}
      />
      {error !== null ? (
        <LoadError
          message={waiting ? `${rangeLabel(months)}: ${error}` : error}
          onRetry={overview.retry}
        />
      ) : null}
      {shown ? children : error === null ? <PageSkeleton /> : null}
    </>
  );
}

/** Nur gesetzt, wenn nicht alle Monate des Zeitraums Platz haben. */
function cutLabel({ isCut, months, span }: ShownMonths): string | null {
  if (!isCut) return null;
  const hint = `Nur die letzten ${months.length} Monate, Σ zählt ${spanLabel(span)}.`;
  return months.length < MONTHS_PER_WINDOW ? `${hint} Im Querformat passen mehr.` : hint;
}

function busyLabel({ months, overview, shown }: MonthView): string | null {
  if (!overview.refreshing) return null;
  return shown?.overview !== overview ? `Lädt ${rangeLabel(months)}…` : 'Aktualisiere…';
}

interface MonthPanelProps {
  view: MonthView;
  shown: ShownMonths;
  items: OverviewItem[];
  virtualItems: DashboardVirtualMeasuringPoint[];
  /** Muss stabil sein, siehe `MonthTable`. */
  rowHref: (row: MonthRow) => string;
  /** Ab 1200 px auf der Übersicht: Zeilen und Lücken wählen für die Spalte daneben. */
  column?: { selectedMpId: number | null; onSelect: SelectRow } | null;
}

/** Überschrift und Monatstabelle. `items` und `virtualItems` müssen stabil sein. */
export function MonthPanel(props: MonthPanelProps) {
  const { view, shown, items, virtualItems, rowHref, column = null } = props;
  const { me } = useAuth();
  const { months, span, overview } = shown;
  const now = useNow();
  const { isDue } = useOpenPoints(now, overview.asOf);
  const loaded = hasConsumption(overview);
  const groups = useMemo(
    () => buildMonthGroups(items, virtualItems, months, now, { isDue, loaded, span }),
    [items, virtualItems, months, span, now, isDue, loaded],
  );
  return (
    <>
      {overview.snapshotOnly ? (
        <p role="note" className="text-body-sm text-secondary">
          Ohne Verbindung sind nur die Messstellen verfügbar, keine Monatswerte.
        </p>
      ) : null}
      {overview.pointsOnly ? (
        <p role="note" className="text-body-sm text-secondary">
          Die Verbräuche fehlen, solange sich die Übersicht nicht laden lässt.
        </p>
      ) : null}
      <div>
        <MonthsHead label={rangeLabel(months)} busy={busyLabel(view)} cut={cutLabel(shown)} />
        <MonthTable
          groups={groups}
          months={months}
          rowHref={rowHref}
          gapHref={canRecord(me) ? (column ? columnGapHref : gapHref) : null}
          selectedMpId={column?.selectedMpId ?? null}
          onSelect={column?.onSelect}
        />
      </div>
    </>
  );
}

interface MonthsHeadProps {
  label: string;
  busy: string | null;
  cut: string | null;
}

function MonthsHead({ label, busy, cut }: MonthsHeadProps) {
  return (
    <div role="status" className="pb-2">
      <p className="text-headline text-label">{label}</p>
      {/* Die Zeile bleibt frei, damit die Tabelle beim Laden nicht springt. */}
      <p className="min-h-4.5 text-caption text-tertiary">{busy ?? cut}</p>
    </div>
  );
}
