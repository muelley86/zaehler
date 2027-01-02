/**
 * Startseite: was fällig ist, und der Weg in den Rundgang. Am Handy darunter die
 * Messstellen als Liste, ab 768 px die Monatstabelle. Nur eine von beiden ist
 * eingehängt. Ab 1200 px steht rechts daneben das Erfassen (`RecordColumn`).
 */

import { useCallback, useMemo, useState } from 'react';

import { LargeTitle, Pill } from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import {
  useDashboardFilters,
  type DashboardFiltersState,
} from '@/features/dashboard/useDashboardFilters';
import { useFilterPrefs } from '@/features/prefs/filter-prefs-context';
import { canRecord } from '@/lib/permissions';
import type { DashboardVirtualMeasuringPoint } from '@/lib/types';
import { useLatestRef } from '@/lib/useLatestRef';
import { useIsDesktop, useIsWide } from '@/lib/useMediaQuery';
import { boolCodec, useStickyState } from '@/lib/useStickyState';

import { DueHeader, RoundButtons } from './DueHeader';
import { DueList } from './DueList';
import { inRoundOrder } from './dueOrder';
import { MonthPanel, MonthViewFrame } from './MonthPages';
import type { OverviewItem } from './monthTable';
import type { SelectRow } from './MonthTableRow';
import { PartialHint, SelectionFilters, SelectionNotice } from './OverviewParts';
import { RecordColumn } from './RecordColumn';
import { columnHref, readingsHref, recordHref } from './rowLinks';
import { useColumnFocus } from './useColumnFocus';
import { useColumnSelection } from './useColumnSelection';
import { useMoveToRecordPage } from './useMoveToRecordPage';
import { useMonthView, type MonthView, type ShownMonths } from './useMonthView';
import { useOpenPoints } from './useOpenPoints';
import { hasConsumption, useNow } from './useOverview';
import { useSelection } from './useSelection';

const NO_ITEMS: OverviewItem[] = [];
const NO_VIRTUAL: DashboardVirtualMeasuringPoint[] = [];
const DUE_ONLY_KEY = 'filters.overview.dueOnly';

export function OverviewPage() {
  const filter = useDashboardFilters();
  // Am Handy steht hier keine Monatstabelle, der Zeitraum ändert also nichts.
  const view = useMonthView(useIsDesktop());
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

function useOverviewContent({ shown, filter }: OverviewContentProps) {
  const isDesktop = useIsDesktop();
  const isWide = useIsWide();
  const now = useNow();
  const { rememberFilters } = useFilterPrefs();
  const [dueSwitch, setDueOnly] = useStickyState(DUE_ONLY_KEY, false, rememberFilters, boolCodec);
  const dueOnly = isDesktop && dueSwitch;
  const all = shown.overview.items ?? NO_ITEMS;
  const selection = useSelection(all, shown.overview.virtualItems, filter.filters);
  const { isDue, isOpen } = useOpenPoints(now, shown.overview.asOf);
  const due = useMemo(() => inRoundOrder(selection.items.filter(isDue)), [selection.items, isDue]);
  const open = useMemo(() => due.filter(isOpen), [due, isOpen]);

  const { box, focus } = useColumnFocus();
  const visible = dueOnly ? due : selection.items;
  const { filters } = filter;
  const chosen = useColumnSelection({ enabled: isWide, all, visible, open, filters, dueOnly, box });
  useMoveToRecordPage(chosen.item?.id ?? null);

  return {
    ...{ isDesktop, isWide, now, dueOnly, setDueOnly, all, selection, due, open },
    ...{ isDue, isOpen, visible, box, focus, chosen },
  };
}

type Content = ReturnType<typeof useOverviewContent>;

const WITH_COLUMN = 'grid grid-cols-[minmax(0,1fr)_22.5rem] items-start gap-6';

/** Kopf, Filter und Messstellen; ab 1200 px daneben die Spalte zum Erfassen. */
function OverviewContent(props: OverviewContentProps) {
  const content = useOverviewContent(props);
  const { isWide, now, all, open, isOpen, chosen, box, focus } = content;
  const { item, ...column } = chosen;
  const [picks, setPicks] = useState(0);
  const shownMpId = item?.id ?? null;
  const handleSelect = useLatestRef((mpId: number, byKeyboard: boolean) => {
    setPicks((count) => count + 1);
    if (!byKeyboard) return;
    focus.expect();
    if (mpId === shownMpId) focus.arrive();
  });
  const onSelect = useCallback<SelectRow>(
    (...args) => handleSelect.current(...args),
    [handleSelect],
  );

  return (
    <div className={isWide && item ? WITH_COLUMN : undefined}>
      <div className="min-w-0 space-y-5">
        <Main {...props} content={content} onSelect={onSelect} />
      </div>
      {isWide && item ? (
        <RecordColumn
          {...column}
          {...{ item, all, open, isOpen, now, box, focus }}
          months={props.shown.loadedMonths}
          loaded={hasConsumption(props.shown.overview)}
          picks={picks}
        />
      ) : null}
    </div>
  );
}

interface MainProps extends OverviewContentProps {
  content: Content;
  onSelect: SelectRow;
}

function Main({ view, shown, filter, content, onSelect }: MainProps) {
  const { isDesktop, isWide, dueOnly, setDueOnly, all, selection, due } = content;
  const filtered = filter.activeCount > 0;
  const dueSwitch = (
    <Pill active={dueOnly} onClick={() => setDueOnly((on) => !on)}>
      Nur fällige
    </Pill>
  );
  return (
    <>
      {selection.state === 'ready' ? (
        <DueHeader
          items={all}
          selected={selection.items}
          due={due}
          filtered={filtered}
          withRound={!isWide}
        />
      ) : isWide ? null : (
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
          <Points {...{ view, shown, content, filtered, onSelect }} />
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

interface PointsProps extends Pick<MainProps, 'view' | 'shown' | 'content' | 'onSelect'> {
  filtered: boolean;
}

function Points({ view, shown, content, filtered, onSelect }: PointsProps) {
  const pageHref = canRecord(useAuth().me) ? recordHref : readingsHref;
  const { isDesktop, isWide, dueOnly, selection, isDue, visible, chosen } = content;
  const virtualItems = dueOnly ? NO_VIRTUAL : selection.virtualItems;
  if (!isDesktop) {
    return <DueList items={visible} {...{ virtualItems, isDue }} rowHref={pageHref} />;
  }
  if (dueOnly && visible.length === 0) {
    return (
      <p className="text-body text-secondary">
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
      items={visible}
      virtualItems={virtualItems}
      rowHref={isWide ? columnHref : pageHref}
      column={isWide ? { selectedMpId: chosen.item?.id ?? null, onSelect } : null}
    />
  );
}
