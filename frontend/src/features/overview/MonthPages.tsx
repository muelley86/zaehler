/** Geladene Monate mit Blättern, für die Übersicht und die Ansicht „Monate“. */

import { useMemo, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, type LucideIcon } from 'lucide-react';

import { StaleDataHint } from '@/components/StaleDataHint';
import { PageSkeleton } from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import type { DashboardVirtualMeasuringPoint } from '@/lib/types';
import { canRecord } from '@/lib/permissions';

import { buildMonthGroups, type MonthRow, type OverviewItem } from './monthTable';
import type { SelectRow } from './MonthTableRow';
import { MonthTable } from './MonthTableView';
import { monthLabel } from './monthWindow';
import { LoadError } from './OverviewParts';
import { columnGapHref, gapHref } from './rowLinks';
import type { MonthPages } from './useMonthPages';
import type { MonthView, ShownMonths } from './useMonthView';
import { useOpenPoints } from './useOpenPoints';
import { hasConsumption, useNow } from './useOverview';

/** „Juni bis September 2026“, über den Jahreswechsel mit beiden Jahren. */
function rangeLabel(months: string[]): string {
  const first = months[0];
  const last = months.at(-1);
  if (first === undefined || last === undefined) return '';
  const start = monthLabel(first);
  const sameYear = first.slice(0, 4) === last.slice(0, 4);
  return `${sameYear ? start.replace(/ \d+$/, '') : start} bis ${monthLabel(last)}`;
}

/** Alter, Fehler und Platzhalter; darunter der Inhalt, sobald es einen gibt. */
export function MonthViewFrame({ view, children }: { view: MonthView; children: ReactNode }) {
  const { pages, overview, shown } = view;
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
          message={waiting ? `${rangeLabel(pages.months)}: ${error}` : error}
          onRetry={overview.retry}
        />
      ) : null}
      {shown ? children : error === null ? <PageSkeleton /> : null}
    </>
  );
}

function busyLabel({ pages, overview, shown }: MonthView): string | null {
  if (!overview.refreshing) return null;
  return shown?.overview !== overview ? `Lädt ${rangeLabel(pages.months)}…` : 'Aktualisiere…';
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

/** Blättern und Monatstabelle. `items` und `virtualItems` müssen stabil sein. */
export function MonthPanel(props: MonthPanelProps) {
  const { view, shown, items, virtualItems, rowHref, column = null } = props;
  const { me } = useAuth();
  const { months, overview } = shown;
  const now = useNow();
  const { isDue } = useOpenPoints(now, overview.asOf);
  const loaded = hasConsumption(overview);
  const groups = useMemo(
    () => buildMonthGroups(items, virtualItems, months, now, { isDue, loaded }),
    [items, virtualItems, months, now, isDue, loaded],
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
        <Pager label={rangeLabel(months)} busy={busyLabel(view)} pages={view.pages} />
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

interface PagerProps {
  label: string;
  busy: string | null;
  pages: MonthPages;
}

function Pager({ label, busy, pages }: PagerProps) {
  return (
    <div className="flex items-start justify-between gap-3 pb-2">
      <div role="status" className="min-w-0">
        <p className="flex min-h-10 items-center text-headline text-label">{label}</p>
        {/* Die Zeile bleibt frei, damit die Tabelle beim Laden nicht springt. */}
        <p className="min-h-4.5 text-caption text-tertiary">{busy}</p>
      </div>
      <div className="flex shrink-0 gap-1">
        <PagerButton icon={ChevronLeft} label="Zurück, frühere Monate" onClick={pages.older} />
        <PagerButton
          icon={ChevronRight}
          label="Weiter, spätere Monate"
          onClick={pages.newer}
          disabled={pages.isLatest}
        />
      </div>
    </div>
  );
}

interface PagerButtonProps {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  disabled?: boolean;
}

function PagerButton({ icon: Icon, label, onClick, disabled = false }: PagerButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className="flex h-10 w-10 items-center justify-center rounded-pill bg-fill text-label transition-colors enabled:hover:bg-fill-strong disabled:cursor-not-allowed disabled:opacity-40"
    >
      <Icon size={20} aria-hidden />
    </button>
  );
}
