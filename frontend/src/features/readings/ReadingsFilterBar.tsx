/** Suche und Filter der Erfassungen: am Handy Suchfeld und Dialog, ab 768 px alles in einer Zeile. */

import { useMemo } from 'react';
import { Search } from 'lucide-react';

import { GlobalDateRange } from '@/components/GlobalDateRange';
import {
  FilterSheet,
  MultiSelectDropdown,
  ResetFiltersButton,
  TextField,
  type DropdownOption,
} from '@/components/ui';
import { useFilterPrefs } from '@/features/prefs/filter-prefs-context';
import { formatRangeShort } from '@/lib/dateRange';
import { TYPE_LABELS } from '@/lib/meterLabels';
import type { MeasuringPointRead, MeterType } from '@/lib/types';
import { useIsDesktop } from '@/lib/useMediaQuery';

import { codeLabel, type RegisterIndex } from './entryItems';
import type { ItemKind } from './readingsListCache';
import { KIND_LABELS, activeFilters, type ReadingsFilters } from './useReadingsFilters';

interface ReadingsFilterBarProps {
  filters: ReadingsFilters;
  points: readonly MeasuringPointRead[];
  registers: RegisterIndex;
}

export function ReadingsFilterBar({ filters, points, registers }: ReadingsFilterBarProps) {
  const isDesktop = useIsDesktop();
  const { dateRange } = useFilterPrefs();
  const { values, set, reset } = filters;
  const chips = activeFilters(filters, points, registers);
  const search = (
    <TextField
      type="search"
      aria-label="Suchen"
      placeholder="Suchen"
      title="Name, Notiz oder Zählernummer"
      value={values.search}
      onChange={(e) => set.search(e.target.value)}
      trailing={<Search size={16} aria-hidden className="shrink-0 text-tertiary" />}
      className="min-w-0 flex-1 md:max-w-72 md:min-w-56"
    />
  );
  const dropdowns = <Dropdowns {...{ filters, points, registers }} />;

  if (isDesktop) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        {search}
        {dropdowns}
        <GlobalDateRange />
        {chips.length > 0 || values.search ? <ResetFiltersButton onReset={reset} /> : null}
      </div>
    );
  }
  return (
    <FilterSheet
      activeCount={chips.length}
      chips={[{ key: 'range', label: formatRangeShort(dateRange) }, ...chips]}
      onReset={reset}
      leading={search}
    >
      <GlobalDateRange />
      <div className="flex flex-wrap items-center gap-2">{dropdowns}</div>
    </FilterSheet>
  );
}

function toOptions<T extends string>(labels: Record<T, string>): DropdownOption<T>[] {
  return (Object.keys(labels) as T[]).map((value) => ({ value, label: labels[value] }));
}

const TYPE_OPTIONS = toOptions<MeterType>(TYPE_LABELS);
const KIND_OPTIONS = toOptions<ItemKind>(KIND_LABELS);

function Dropdowns({ filters: { values, set }, points, registers }: ReadingsFilterBarProps) {
  const locations = useMemo<DropdownOption<number | null>[]>(() => {
    const names = new Map(
      points.flatMap((mp) =>
        mp.location_id === null
          ? []
          : [[mp.location_id, mp.location_name ?? `Standort ${mp.location_id}`] as const],
      ),
    );
    return [
      ...[...names].map(([value, label]) => ({ value, label })),
      { value: null, label: 'ohne Standort' },
    ];
  }, [points]);
  const obis = useMemo(
    () =>
      [
        ...new Map(
          [...registers.values()].map((r) => [
            r.obisCode,
            codeLabel(r.obisCode, registers, values.mp),
          ]),
        ),
      ]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([value, label]) => ({ value, label })),
    [registers, values.mp],
  );
  return (
    <>
      <MultiSelectDropdown
        label="Standorte"
        options={locations}
        selected={values.location}
        onChange={set.location}
      />
      <MultiSelectDropdown
        label="Zählerart"
        options={TYPE_OPTIONS}
        selected={values.type}
        onChange={set.type}
      />
      <MultiSelectDropdown
        label="Messstellen"
        options={points.map((mp) => ({ value: mp.id, label: mp.name }))}
        selected={values.mp}
        onChange={set.mp}
      />
      <MultiSelectDropdown label="OBIS" options={obis} selected={values.obis} onChange={set.obis} />
      <MultiSelectDropdown
        label="Art"
        options={KIND_OPTIONS}
        selected={values.kind}
        onChange={set.kind}
      />
    </>
  );
}
