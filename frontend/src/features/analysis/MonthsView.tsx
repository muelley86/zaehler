/** Ansicht „Monate“: die Monatstabelle mit Blättern und den gemeinsamen Filtern. */

import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, type LucideIcon } from 'lucide-react';

import { StaleDataHint } from '@/components/StaleDataHint';
import { PageSkeleton } from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import type { DashboardFiltersState } from '@/features/dashboard/useDashboardFilters';
import { buildMonthGroups, type MonthRow, type OverviewItem } from '@/features/overview/monthTable';
import { MonthTable } from '@/features/overview/MonthTableView';
import { monthLabel } from '@/features/overview/monthWindow';
import { useOverview, type Overview } from '@/features/overview/useOverview';
import { recordPath } from '@/features/recording/recordAddress';
import { canRecord } from '@/lib/permissions';

import { LoadError, PartialHint, SelectionFilters, SelectionNotice } from './AnalysisParts';
import { useMonthPages, type MonthPages } from './useMonthPages';
import { useSelection } from './useSelection';

const NO_ITEMS: OverviewItem[] = [];

// Auf Modulebene, damit die Zeilen der Tabelle nicht bei jeder Eingabe neu zeichnen.
const virtualHref = (row: MonthRow): string => `/verrechnung/${row.mpId}`;
const adminHref = (row: MonthRow): string =>
  row.virtual ? virtualHref(row) : `/admin/messstellen/${row.mpId}`;
/** Die Detailseite gehört zur Verwaltung; alle anderen sehen die Erfassungen. */
const readingsHref = (row: MonthRow): string =>
  row.virtual ? virtualHref(row) : `/erfassungen?mp=${row.mpId}`;
const recordHref = (row: MonthRow): string =>
  recordPath(row.mpId) + (row.gapMonth === null ? '' : `&monat=${row.gapMonth}`);

/** „Juni bis September 2026“, über den Jahreswechsel mit beiden Jahren. */
function rangeLabel(months: string[]): string {
  const first = months[0];
  const last = months.at(-1);
  if (first === undefined || last === undefined) return '';
  const start = monthLabel(first);
  const sameYear = first.slice(0, 4) === last.slice(0, 4);
  return `${sameYear ? start.replace(/ \d+$/, '') : start} bis ${monthLabel(last)}`;
}

interface Shown {
  months: string[];
  overview: Overview;
}

/** Bis ein neues Fenster da ist, bleibt das zuletzt geladene stehen. */
function useShown(months: string[], overview: Overview): Shown | null {
  const [kept, setKept] = useState<Shown | null>(null);
  if (overview.items === null) return kept;
  const shown = { months, overview };
  if (kept?.months !== months || kept.overview.items !== overview.items) setKept(shown);
  return shown;
}

export function MonthsView({ filter }: { filter: DashboardFiltersState }) {
  const pages = useMonthPages();
  const overview = useOverview(pages.range);
  const shown = useShown(pages.months, overview);
  const waiting = shown !== null && overview.items === null;

  return (
    <>
      <StaleDataHint
        servedAt={shown?.overview.servedAt ?? null}
        fromCache={shown?.overview.fromCache ?? false}
      />
      {overview.error !== null ? (
        <LoadError
          message={waiting ? `${rangeLabel(pages.months)}: ${overview.error}` : overview.error}
          onRetry={overview.retry}
        />
      ) : null}
      {shown ? (
        <MonthsContent
          shown={shown}
          filter={filter}
          pages={pages}
          busy={
            !overview.refreshing
              ? null
              : waiting
                ? `Lädt ${rangeLabel(pages.months)}…`
                : 'Aktualisiere…'
          }
        />
      ) : overview.error === null ? (
        <PageSkeleton />
      ) : null}
    </>
  );
}

interface MonthsContentProps {
  shown: Shown;
  filter: DashboardFiltersState;
  pages: MonthPages;
  busy: string | null;
}

function MonthsContent({ shown, filter, pages, busy }: MonthsContentProps) {
  const { me } = useAuth();
  const { months, overview } = shown;
  const selection = useSelection(overview.items ?? NO_ITEMS, overview.virtualItems, filter.filters);
  const { items, virtualItems, state } = selection;
  const groups = useMemo(
    () => buildMonthGroups(items, virtualItems, months, new Date()),
    [items, virtualItems, months],
  );

  return (
    <>
      <SelectionFilters filter={filter} selection={selection} />
      {state === 'ready' ? (
        <>
          {overview.partial ? <PartialHint /> : null}
          {overview.snapshotOnly ? (
            <p role="note" className="text-body-sm text-secondary">
              Ohne Verbindung sind nur die Messstellen verfügbar, keine Monatswerte.
            </p>
          ) : null}
          <div>
            <Pager label={rangeLabel(months)} busy={busy} pages={pages} />
            <MonthTable
              groups={groups}
              months={months}
              rowHref={me?.role === 'admin' ? adminHref : readingsHref}
              gapHref={canRecord(me) ? recordHref : null}
            />
          </div>
        </>
      ) : (
        <SelectionNotice state={state} />
      )}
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
