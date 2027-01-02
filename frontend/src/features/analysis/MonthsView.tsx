/** Ansicht „Monate“: die Monatstabelle mit Blättern und den gemeinsamen Filtern. */

import { useAuth } from '@/features/auth/auth-context';
import type { DashboardFiltersState } from '@/features/dashboard/useDashboardFilters';
import { MonthPanel, MonthViewFrame } from '@/features/overview/MonthPages';
import type { OverviewItem } from '@/features/overview/monthTable';
import { PartialHint, SelectionFilters, SelectionNotice } from '@/features/overview/OverviewParts';
import { adminHref, readingsHref } from '@/features/overview/rowLinks';
import { useMonthView, type MonthView, type ShownMonths } from '@/features/overview/useMonthView';
import { useSelection } from '@/features/overview/useSelection';

const NO_ITEMS: OverviewItem[] = [];

export function MonthsView({ filter }: { filter: DashboardFiltersState }) {
  const view = useMonthView();
  return (
    <MonthViewFrame view={view}>
      {view.shown ? <MonthsContent view={view} shown={view.shown} filter={filter} /> : null}
    </MonthViewFrame>
  );
}

interface MonthsContentProps {
  view: MonthView;
  shown: ShownMonths;
  filter: DashboardFiltersState;
}

function MonthsContent({ view, shown, filter }: MonthsContentProps) {
  const isAdmin = useAuth().me?.role === 'admin';
  const { items, virtualItems, partial } = shown.overview;
  const selection = useSelection(items ?? NO_ITEMS, virtualItems, filter.filters);
  return (
    <>
      <SelectionFilters filter={filter} selection={selection} />
      {selection.state === 'ready' ? (
        <>
          {partial ? <PartialHint /> : null}
          <MonthPanel
            view={view}
            shown={shown}
            items={selection.items}
            virtualItems={selection.virtualItems}
            // Die Detailseite gehört zur Verwaltung; alle anderen sehen die Erfassungen.
            rowHref={isAdmin ? adminHref : readingsHref}
          />
        </>
      ) : (
        <SelectionNotice state={selection.state} />
      )}
    </>
  );
}
