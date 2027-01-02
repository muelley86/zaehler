/**
 * Filterleiste des Dashboards in zwei Darstellungen, per JS umgeschaltet
 * (`useIsDesktop`) statt per `hidden md:flex`: Die Dropdowns rendern ihr Panel
 * in ein Portal — stünden beide Varianten gleichzeitig im DOM, gäbe es jedes
 * Steuerelement doppelt (mehrdeutige Queries, doppelte Fokus-Ziele).
 *
 * - Desktop: alle Dropdowns inline in einer Section.
 * - Mobile: eine schmale Toolbar mit „Filter"-Button (Zähler-Badge) und
 *   Chips der aktiven Auswahl; die Dropdowns selbst liegen im Sheet.
 */

import type { ReactNode } from 'react';

import { FilterSheet, MultiSelectDropdown, ResetFiltersButton, Section } from '@/components/ui';
import type { DropdownOption } from '@/components/ui';
import { useIsDesktop } from '@/lib/useMediaQuery';
import type { MeterType } from '@/lib/types';
import {
  removeChip,
  type DashboardFilters as Filters,
  type FilterChip,
  type FilterOptions,
} from './dashboardSelectors';

/**
 * `collectIdOptions` hängt immer eine „ohne …"-Option an; ein Dropdown ohne
 * echte Werte hätte also genau einen (sinnlosen) Eintrag.
 */
function hasRealOptions(options: DropdownOption<number | null>[]): boolean {
  return options.some((o) => o.value !== null);
}

export interface DashboardFiltersProps {
  filters: Filters;
  options: FilterOptions;
  /** Es gibt überhaupt verrechnete Messstellen — sonst entfällt das Dropdown. */
  virtualAvailable: boolean;
  activeCount: number;
  chips: FilterChip[];
  onChange: (next: Filters) => void;
  onReset: () => void;
  /** Steht in derselben Zeile, am Handy neben dem Knopf. */
  extra?: ReactNode;
}

/** Die sechs Filter-Dropdowns — identisch auf Desktop (inline) und Mobile (im Sheet). */
function FilterDropdowns({
  filters,
  options,
  virtualAvailable,
  onChange,
}: Pick<DashboardFiltersProps, 'filters' | 'options' | 'virtualAvailable' | 'onChange'>) {
  return (
    <>
      {hasRealOptions(options.mainLocations) ? (
        <MultiSelectDropdown
          label="Hauptstandorte"
          options={options.mainLocations}
          selected={filters.mainLocation}
          onChange={(next) => onChange({ ...filters, mainLocation: next })}
        />
      ) : null}
      {hasRealOptions(options.owners) ? (
        <MultiSelectDropdown
          label="Eigentümer"
          options={options.owners}
          selected={filters.owner}
          onChange={(next) => onChange({ ...filters, owner: next })}
        />
      ) : null}
      <MultiSelectDropdown
        label="Zählerstandorte"
        options={options.locations}
        selected={filters.location}
        onChange={(next) => onChange({ ...filters, location: next })}
      />
      <MultiSelectDropdown<MeterType>
        label="Zählerart"
        options={options.types}
        selected={filters.type}
        onChange={(next) => onChange({ ...filters, type: next })}
      />
      <MultiSelectDropdown
        label="Messstellen"
        options={options.measuringPoints}
        selected={filters.measuringPoint}
        onChange={(next) => onChange({ ...filters, measuringPoint: next })}
      />
      {virtualAvailable ? (
        <MultiSelectDropdown
          label="Verrechnete Messstellen"
          options={options.virtual}
          selected={filters.virtual}
          onChange={(next) => onChange({ ...filters, virtual: next })}
        />
      ) : null}
    </>
  );
}

export function DashboardFilters(props: DashboardFiltersProps) {
  const { filters, options, virtualAvailable, activeCount, chips, onChange, onReset, extra } =
    props;
  const isDesktop = useIsDesktop();

  const dropdowns = (
    <FilterDropdowns
      filters={filters}
      options={options}
      virtualAvailable={virtualAvailable}
      onChange={onChange}
    />
  );

  if (isDesktop) {
    return (
      <Section>
        <div className="flex flex-wrap items-center gap-2 p-4">
          {dropdowns}
          {extra}
          {activeCount > 0 ? <ResetFiltersButton onReset={onReset} /> : null}
        </div>
      </Section>
    );
  }

  return (
    <FilterSheet
      activeCount={activeCount}
      chips={chips.map((chip) => ({
        key: chip.key,
        label: chip.label,
        onRemove: () => onChange(removeChip(filters, chip)),
      }))}
      onReset={onReset}
      extra={extra}
    >
      <div className="flex flex-wrap items-center gap-2">{dropdowns}</div>
    </FilterSheet>
  );
}
