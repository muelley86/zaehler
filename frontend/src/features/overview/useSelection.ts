/** Messstellen nach den gemeinsamen Filtern, für Übersicht, „Monate“ und „Verbrauch“. */

import { useMemo } from 'react';

import {
  activeFilterChips,
  buildFilterOptions,
  selectFilteredItems,
  selectFilteredVirtual,
  type DashboardFilters,
  type FilterChip,
  type FilterOptions,
} from '@/features/dashboard/dashboardSelectors';
import type { DashboardMeasuringPoint, DashboardVirtualMeasuringPoint } from '@/lib/types';

/** `none`: nichts eingerichtet, `noMatch`: die Filter treffen nichts. */
export type SelectionState = 'none' | 'noMatch' | 'ready';

export interface Selection<T extends DashboardMeasuringPoint = DashboardMeasuringPoint> {
  items: T[];
  virtualItems: DashboardVirtualMeasuringPoint[];
  virtualAvailable: boolean;
  options: FilterOptions;
  chips: FilterChip[];
  state: SelectionState;
}

/** `items` und `virtualItems` müssen stabil sein, sonst rechnet jede Darstellung neu. */
export function useSelection<T extends DashboardMeasuringPoint>(
  items: T[],
  virtualItems: DashboardVirtualMeasuringPoint[],
  filters: DashboardFilters,
): Selection<T> {
  return useMemo(() => {
    const shown = selectFilteredItems(items, filters);
    const shownVirtual = selectFilteredVirtual(virtualItems, filters);
    const options = buildFilterOptions(items, virtualItems, filters);
    const isEmpty = items.length + virtualItems.length === 0;
    const isMiss = shown.length + shownVirtual.length === 0;
    return {
      items: shown,
      virtualItems: shownVirtual,
      virtualAvailable: virtualItems.length > 0,
      options,
      chips: activeFilterChips(filters, options, items),
      state: isEmpty ? 'none' : isMiss ? 'noMatch' : 'ready',
    };
  }, [items, virtualItems, filters]);
}
