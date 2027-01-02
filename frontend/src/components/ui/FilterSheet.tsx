/** Filter am Handy: ein Knopf mit Anzahl, der Dialog dazu und die aktiven Filter als Marken. */

import { useRef, useState, type ReactNode } from 'react';
import { Filter, X } from 'lucide-react';

import { Button } from './Button';
import { cx } from './cx';
import { Sheet } from './Sheet';

export interface ActiveFilter {
  key: string;
  label: string;
  /** Fehlt bei Angaben, die immer gelten (Zeitraum): Antippen öffnet dann die Filter. */
  onRemove?: () => void;
}

interface FilterSheetProps {
  activeCount: number;
  chips: readonly ActiveFilter[];
  onReset: () => void;
  /** Steht vor dem Knopf, etwa ein Suchfeld. */
  leading?: ReactNode;
  /** Steht hinter dem Knopf. */
  extra?: ReactNode;
  children: ReactNode;
}

export function ResetFiltersButton({ onReset }: { onReset: () => void }) {
  return (
    <button
      type="button"
      onClick={onReset}
      className="min-h-10 text-caption font-semibold text-primary-deep md:min-h-0"
    >
      Filter zurücksetzen
    </button>
  );
}

export function FilterSheet(props: FilterSheetProps) {
  const { activeCount, chips, onReset, leading, extra, children } = props;
  const [isOpen, setIsOpen] = useState(false);
  const open = () => setIsOpen(true);
  const close = () => setIsOpen(false);
  const box = useRef<HTMLDivElement>(null);
  return (
    <div ref={box} tabIndex={-1} className="space-y-2 focus-visible:outline-none">
      <div className="flex items-center gap-2">
        {leading}
        <Button
          variant="bordered"
          size="sm"
          leftIcon={<Filter size={14} aria-hidden />}
          aria-label={activeCount > 0 ? `Filter (${activeCount} aktiv)` : 'Filter'}
          onClick={open}
          className="shrink-0"
        >
          Filter
          {activeCount > 0 ? (
            <span className="num inline-flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-primary-fill px-1.5 text-caption font-semibold text-white">
              {activeCount}
            </span>
          ) : null}
        </Button>
        {extra}
      </div>
      {chips.length > 0 ? (
        <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-0.5">
          {chips.map((chip) => (
            <Chip
              key={chip.key}
              chip={chip}
              onOpen={open}
              // Die Marke verschwindet samt Fokus; die Tastatur soll hier weitermachen.
              onRemoved={() => box.current?.focus()}
            />
          ))}
        </div>
      ) : null}
      <Sheet open={isOpen} onClose={close} title="Filter">
        <div className="space-y-4">
          {children}
          {activeCount > 0 ? <ResetFiltersButton onReset={onReset} /> : null}
          <Button variant="filled" fullWidth onClick={close}>
            Fertig
          </Button>
        </div>
      </Sheet>
    </div>
  );
}

interface ChipProps {
  chip: ActiveFilter;
  onOpen: () => void;
  onRemoved: () => void;
}

function Chip({ chip, onOpen, onRemoved }: ChipProps) {
  const { label, onRemove } = chip;
  return (
    <button
      type="button"
      aria-label={onRemove ? `${label} entfernen` : `${label} ändern`}
      onClick={() => {
        if (!onRemove) return onOpen();
        onRemove();
        onRemoved();
      }}
      className={cx(
        'flex min-h-10 shrink-0 items-center gap-1 rounded-pill border-hairline px-2.5 text-caption font-medium',
        onRemove
          ? 'border-primary bg-primary-soft text-primary-deep'
          : 'border-border bg-fill text-secondary',
      )}
    >
      {label}
      {onRemove ? <X size={12} aria-hidden /> : null}
    </button>
  );
}
