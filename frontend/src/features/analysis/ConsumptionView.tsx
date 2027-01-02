/** Ansicht „Verbrauch“: Kennzahlen, Balken je Monat, Abweichungen und größte Verbraucher. */

import { useId, useMemo, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';

import { GlobalDateRange } from '@/components/GlobalDateRange';
import { StaleDataHint } from '@/components/StaleDataHint';
import { PageSkeleton, Section } from '@/components/ui';
import {
  DEVIATION_PCT,
  selectDeviationInsights,
  selectKpiTiles,
  selectTopConsumers,
} from '@/features/dashboard/dashboardMetrics';
import { DeviationsCard } from '@/features/dashboard/InsightCards';
import { KpiTiles } from '@/features/dashboard/KpiTiles';
import { TopConsumers } from '@/features/dashboard/TopConsumers';
import { useDashboardData } from '@/features/dashboard/useDashboardData';
import type { DashboardFiltersState } from '@/features/dashboard/useDashboardFilters';
import {
  LoadError,
  PartialHint,
  SelectionFilters,
  SelectionNotice,
} from '@/features/overview/OverviewParts';
import { useSelection, type Selection } from '@/features/overview/useSelection';
import { useFilterPrefs } from '@/features/prefs/filter-prefs-context';
import { formatRangeDe } from '@/lib/dateRange';
import type { DashboardResponse, DashboardVirtualMeasuringPoint } from '@/lib/types';

import { TypeMonthBars } from './TypeMonthBars';

const NO_VIRTUAL: DashboardVirtualMeasuringPoint[] = [];

export function ConsumptionView({ filter }: { filter: DashboardFiltersState }) {
  const { dateRange } = useFilterPrefs();
  const { from, to } = dateRange;
  const { data, servedAt, fromCache, refreshing, error, retry } = useDashboardData(from, to);

  return (
    <>
      <GlobalDateRange />
      <StaleDataHint servedAt={servedAt} fromCache={fromCache} />
      {refreshing && data !== null ? <RefreshHint /> : null}
      {error !== null ? <LoadError message={errorText(error, data)} onRetry={retry} /> : null}
      {data !== null ? <ConsumptionContent data={data} filter={filter} /> : null}
      {data === null && error === null ? <PageSkeleton /> : null}
    </>
  );
}

/** Scheitert das Laden, bleiben die alten Zahlen stehen; gesagt wird, für wann sie gelten. */
function errorText(error: string, data: DashboardResponse | null): string {
  if (data === null) return error;
  const range = formatRangeDe({ from: data.from_date ?? '', to: data.to_date ?? '' });
  return `${error} Die Zahlen gelten für ${range}.`;
}

function RefreshHint() {
  return (
    <p role="status" className="flex items-center gap-1.5 px-1 text-caption text-tertiary">
      <Loader2 size={14} className="animate-spin" aria-hidden />
      Aktualisiere…
    </p>
  );
}

interface ConsumptionContentProps {
  data: DashboardResponse;
  filter: DashboardFiltersState;
}

function ConsumptionContent({ data, filter }: ConsumptionContentProps) {
  const selection = useSelection(data.items, data.virtual_items ?? NO_VIRTUAL, filter.filters);
  return (
    <>
      <SelectionFilters filter={filter} selection={selection} />
      {selection.state === 'ready' ? (
        <>
          {data.partial ? <PartialHint /> : null}
          <Figures data={data} selection={selection} />
        </>
      ) : (
        <SelectionNotice state={selection.state} />
      )}
    </>
  );
}

/** „01.06.2026 – 31.07.2026“ unter den Kennzahlen; `null` ohne Vergleichszeitraum. */
function compareLabelOf(data: DashboardResponse, { items, virtualItems }: Selection) {
  const { previous_from_date: from, previous_to_date: to } = data;
  if (!from || !to) return null;
  const range = formatRangeDe({ from, to });
  const shortened = [...items, ...virtualItems].some((item) =>
    item.totals.some((total) => total.previous_shortened),
  );
  return shortened ? `${range}, davon nur so viele Tage, wie aktuell abgelesen sind` : range;
}

function Figures({ data, selection }: { data: DashboardResponse; selection: Selection }) {
  const { items, virtualItems } = selection;
  const tiles = useMemo(() => selectKpiTiles(items, virtualItems), [items, virtualItems]);
  const deviations = useMemo(() => selectDeviationInsights(items), [items]);
  const topGroups = useMemo(() => selectTopConsumers(items), [items]);
  const compareLabel = compareLabelOf(data, selection);

  return (
    <div className="space-y-8">
      <Block title="Verbrauch im Zeitraum">
        {tiles.length > 0 ? (
          <KpiTiles tiles={tiles} {...(compareLabel ? { compareLabel } : {})} />
        ) : (
          <EmptyText>Keine Verbrauchswerte im Zeitraum.</EmptyText>
        )}
      </Block>
      <Block title="Verbrauch je Monat">
        <TypeMonthBars items={items} from={data.from_date} to={data.to_date} />
      </Block>
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2 lg:items-start lg:gap-5">
        <Block title={`Abweichungen über ${DEVIATION_PCT} %`}>
          <DeviationsCard insights={deviations} />
        </Block>
        <Block title="Größte Verbraucher">
          {topGroups.length > 0 ? (
            <TopConsumers groups={topGroups} />
          ) : (
            <EmptyText>
              Für eine Rangfolge braucht es mindestens zwei Messstellen derselben Zählerart mit
              Bezug im Zeitraum.
            </EmptyText>
          )}
        </Block>
      </div>
    </div>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="min-w-0 space-y-3">
      <h2 id={id} className="px-1 text-title-3 text-label">
        {title}
      </h2>
      {children}
    </section>
  );
}

function EmptyText({ children }: { children: ReactNode }) {
  return (
    <Section>
      <p className="p-4 text-body text-secondary">{children}</p>
    </Section>
  );
}
