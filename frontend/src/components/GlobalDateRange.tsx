import { ChevronLeft, ChevronRight } from 'lucide-react';

import { useFilterPrefs } from '@/features/prefs/filter-prefs-context';
import { formatRangeLines, formatRangeShort } from '@/lib/dateRange';
import { DateInput, Dropdown } from '@/components/ui';
import { cx } from '@/components/ui/cx';

type Variant = 'rail' | 'mobile';

const RAIL_TRIGGER =
  'flex w-full flex-col items-center rounded-pill px-1 py-1.5 text-center text-caption leading-4 font-semibold text-on-brand transition-colors hover:bg-white/10';
const RAIL_ARROW = 'h-9 flex-1 rounded-pill text-brand-muted hover:bg-white/10 hover:text-on-brand';
const MOBILE_ARROW = 'h-11 w-11 rounded-full text-tertiary hover:bg-fill hover:text-label';

/**
 * Seitenübergreifender Zeitraum (`FilterPrefsProvider`), zentral im App-Rahmen:
 * `rail` im Menü links über „Übersicht“, `mobile` als Zeile unter der Kopfzeile.
 * Monats-Sprünge per `◀`/`▶`, genaue Tage über das von/bis-Popover.
 */
export function GlobalDateRange({ variant }: { variant: Variant }) {
  const { dateRange, stepMonth } = useFilterPrefs();
  const previous = <MonthArrow dir="prev" variant={variant} onClick={() => stepMonth(-1)} />;
  const next = <MonthArrow dir="next" variant={variant} onClick={() => stepMonth(1)} />;

  if (variant === 'rail') {
    return (
      <div
        role="group"
        aria-label="Zeitraum"
        data-testid="global-date-range-rail"
        className="border-y-hairline shrink-0 border-white/20 py-1"
      >
        <Dropdown label={<RailLabel />} triggerClassName={RAIL_TRIGGER} hideChevron>
          <RangeFields />
        </Dropdown>
        <div className="flex">
          {previous}
          {next}
        </div>
      </div>
    );
  }
  return (
    <div
      role="group"
      aria-label="Zeitraum"
      data-testid="global-date-range-mobile"
      className="flex items-center justify-between gap-0.5"
    >
      {previous}
      <div className="min-w-0">
        <Dropdown label={formatRangeShort(dateRange)} large hideChevron>
          <RangeFields />
        </Dropdown>
      </div>
      {next}
    </div>
  );
}

/** Die Leiste ist zu schmal für beide Daten nebeneinander. */
function RailLabel() {
  const [from, to] = formatRangeLines(useFilterPrefs().dateRange);
  return (
    <>
      <span className="block font-medium text-brand-muted">Zeitraum</span>{' '}
      <span className="num block">{from} –</span> <span className="num block">{to}</span>
    </>
  );
}

function RangeFields() {
  const { dateRange, setFrom, setTo, resetDateRange } = useFilterPrefs();
  return (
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
  );
}

interface MonthArrowProps {
  dir: 'prev' | 'next';
  variant: Variant;
  onClick: () => void;
}

function MonthArrow({ dir, variant, onClick }: MonthArrowProps) {
  const Icon = dir === 'prev' ? ChevronLeft : ChevronRight;
  const label = dir === 'prev' ? 'Einen Monat zurück' : 'Einen Monat vor';
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={cx(
        'flex shrink-0 items-center justify-center transition-colors',
        variant === 'rail' ? RAIL_ARROW : MOBILE_ARROW,
      )}
    >
      <Icon size={20} aria-hidden />
    </button>
  );
}
