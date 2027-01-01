/**
 * Startseite: was fällig ist, und der Weg in den Rundgang. Am Handy darunter die
 * Messstellen als Liste, ab 768 px die Monatstabelle. Nur eine von beiden ist
 * eingehängt.
 */

import { useMemo } from 'react';

import { LargeTitle, Pill } from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import {
  useDashboardFilters,
  type DashboardFiltersState,
} from '@/features/dashboard/useDashboardFilters';
import { useFilterPrefs } from '@/features/prefs/filter-prefs-context';
import { canRecord } from '@/lib/permissions';
import type { DashboardVirtualMeasuringPoint } from '@/lib/types';
import { useIsDesktop } from '@/lib/useMediaQuery';
import { boolCodec, useStickyState } from '@/lib/useStickyState';

import { DueHeader, RoundButtons } from './DueHeader';
import { DueList } from './DueList';
import { dueInRoundOrder } from './dueOrder';
import { MonthPanel, MonthViewFrame } from './MonthPages';
import type { OverviewItem } from './monthTable';
import { PartialHint, SelectionFilters, SelectionNotice } from './OverviewParts';
import { readingsHref, recordHref } from './rowLinks';
import { useMonthView, type MonthView, type ShownMonths } from './useMonthView';
import { useNow } from './useOverview';
import { useSelection, type Selection } from './useSelection';

const NO_ITEMS: OverviewItem[] = [];
const NO_VIRTUAL: DashboardVirtualMeasuringPoint[] = [];
const DUE_ONLY_KEY = 'filters.overview.dueOnly';

export function OverviewPage() {
  const filter = useDashboardFilters();
  const view = useMonthView();
  return (
    <div className="min-h-full bg-bg">
      <div className="space-y-5 p-4 pb-12 md:p-7">
        {/* Klebend läge der Titel über dem klebenden Kopf der Monatstabelle. */}
        <LargeTitle title="Übersicht" sticky={false} className="-mx-1" />
        <MonthViewFrame view={view}>
          {view.shown ? <OverviewContent view={view} shown={view.shown} filter={filter} /> : null}
        </MonthViewFrame>
      </div>
    </div>
  );
}

interface OverviewContentProps {
  view: MonthView;
  shown: ShownMonths;
  filter: DashboardFiltersState;
}

function OverviewContent({ view, shown, filter }: OverviewContentProps) {
  const isDesktop = useIsDesktop();
  const { rememberFilters } = useFilterPrefs();
  const [dueOnly, setDueOnly] = useStickyState(DUE_ONLY_KEY, false, rememberFilters, boolCodec);
  const all = shown.overview.items ?? NO_ITEMS;
  const selection = useSelection(all, shown.overview.virtualItems, filter.filters);
  const now = useNow();
  const due = useMemo(() => dueInRoundOrder(selection.items, now), [selection.items, now]);
  const filtered = filter.activeCount > 0;

  const dueSwitch = (
    <Pill active={dueOnly} onClick={() => setDueOnly((on) => !on)}>
      Nur fällige
    </Pill>
  );
  return (
    <>
      {selection.state === 'ready' ? (
        <DueHeader items={all} selected={selection.items} due={due} filtered={filtered} />
      ) : (
        <RoundButtons items={all} due={NO_ITEMS} />
      )}
      {selection.state !== 'none' ? (
        <SelectionFilters
          filter={filter}
          selection={selection}
          extra={isDesktop ? dueSwitch : <Refreshing active={view.overview.refreshing} />}
        />
      ) : null}
      {selection.state === 'ready' ? (
        <>
          {shown.overview.partial ? <PartialHint list={!isDesktop} /> : null}
          <Points
            {...{ view, shown, selection, filtered }}
            due={isDesktop && dueOnly ? due : null}
          />
        </>
      ) : (
        <SelectionNotice state={selection.state} />
      )}
    </>
  );
}

/** Am Handy; in der Tabelle steht das beim Zeitraum. */
function Refreshing({ active }: { active: boolean }) {
  return (
    <p role="status" className="text-caption text-tertiary">
      {active ? 'Aktualisiere…' : null}
    </p>
  );
}

interface PointsProps {
  view: MonthView;
  shown: ShownMonths;
  selection: Selection<OverviewItem>;
  filtered: boolean;
  /** Nur diese zeigen, bei „Nur fällige“. */
  due: OverviewItem[] | null;
}

function Points({ view, shown, selection, filtered, due }: PointsProps) {
  const isDesktop = useIsDesktop();
  const rowHref = canRecord(useAuth().me) ? recordHref : readingsHref;
  const { items, virtualItems } = selection;
  if (!isDesktop) return <DueList items={items} virtualItems={virtualItems} rowHref={rowHref} />;
  if (due?.length === 0) {
    return (
      <p className="px-1 text-body text-secondary">
        {filtered
          ? 'In der gefilterten Auswahl ist keine Messstelle fällig.'
          : 'Keine Messstelle ist fällig.'}
      </p>
    );
  }
  return (
    <MonthPanel
      view={view}
      shown={shown}
      items={due ?? items}
      virtualItems={due ? NO_VIRTUAL : virtualItems}
      rowHref={rowHref}
    />
  );
}
