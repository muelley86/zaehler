import { ChevronLeft, ChevronRight } from 'lucide-react';

import { useFilterPrefs } from '@/features/prefs/filter-prefs-context';
import { formatRangeShort } from '@/lib/dateRange';
import { DateInput, Dropdown } from '@/components/ui';

/**
 * Seitenübergreifender Zeitraum. Steht bei den Filtern jeder Seite, die ihn
 * nutzt, und bleibt überall derselbe (`FilterPrefsProvider`). Monats-Sprünge per
 * `◀`/`▶`, genaue Tage über das von/bis-Popover.
 */
export function GlobalDateRange() {
  const { dateRange, setFrom, setTo, stepMonth, resetDateRange } = useFilterPrefs();

  return (
    <div data-testid="global-date-range" className="flex items-center gap-0.5">
      <MonthArrow dir="prev" onClick={() => stepMonth(-1)} />
      <div className="min-w-0">
        <Dropdown label={formatRangeShort(dateRange)} large hideChevron>
          <div className="flex flex-col gap-2 p-3">
            <label className="flex flex-col gap-1 text-caption text-tertiary">
              von
              <DateInput value={dateRange.from} onChange={setFrom} aria-label="von" />
            </label>
            <label className="flex flex-col gap-1 text-caption text-tertiary">
              bis
              <DateInput value={dateRange.to} onChange={setTo} aria-label="bis" />
            </label>
            <button
              type="button"
              onClick={resetDateRange}
              className="mt-1 self-start text-caption font-semibold text-primary-deep"
            >
              Datum zurücksetzen
            </button>
          </div>
        </Dropdown>
      </div>
      <MonthArrow dir="next" onClick={() => stepMonth(1)} />
    </div>
  );
}

function MonthArrow({ dir, onClick }: { dir: 'prev' | 'next'; onClick: () => void }) {
  const Icon = dir === 'prev' ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={dir === 'prev' ? 'Einen Monat zurück' : 'Einen Monat vor'}
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-tertiary transition-colors hover:bg-fill hover:text-label"
    >
      <Icon size={20} />
    </button>
  );
}
