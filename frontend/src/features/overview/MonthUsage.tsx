/**
 * Verbrauch je Monat der gewählten Messstelle, aus den geladenen
 * Daten: das laufende Jahresfenster, bei einem früheren Zeitraum dessen Monate. Die Werte stehen als Tabelle für Vorleseprogramme dabei.
 */

import { memo, useMemo } from 'react';

import { cx } from '@/components/ui';
import { formatDe } from '@/lib/format';

import { ColumnSection } from './ColumnSection';
import { itemRows, type MonthCell, type MonthRow, type OverviewItem } from './monthTable';
import { monthLabel } from './monthWindow';

const shortMonth = new Intl.DateTimeFormat('de-DE', { month: 'narrow' });

interface MonthUsageProps {
  item: OverviewItem;
  months: string[];
  now: Date;
  /** `false`: Die Übersicht ist nicht geladen, die Werte sind nur unbekannt. */
  loaded: boolean;
}

export const MonthUsage = memo(function MonthUsage(props: MonthUsageProps) {
  const { item, months, now, loaded } = props;
  const rows = useMemo(() => itemRows(item, months, now), [item, months, now]);
  const withValues = rows.filter(({ cells }) => cells.some(({ value }) => value !== null));
  return (
    <ColumnSection title="Verbrauch je Monat">
      {withValues.length === 0 ? (
        <p className="text-body-sm text-secondary">
          {loaded ? 'Keine Monatswerte in diesem Zeitraum.' : 'Die Monatswerte sind nicht geladen.'}
        </p>
      ) : (
        withValues.map((row) => <RowBars key={row.key} row={row} />)
      )}
    </ColumnSection>
  );
});

interface MeasuredMonth {
  month: string;
  value: number;
}

const measured = (cells: MonthCell[]): MeasuredMonth[] =>
  cells.flatMap(({ month, value }) => (value === null ? [] : [{ month, value }]));

const highest = (months: MeasuredMonth[]): MeasuredMonth | null =>
  months.reduce<MeasuredMonth | null>(
    (top, month) => (top === null || month.value > top.value ? month : top),
    null,
  );

function RowBars({ row }: { row: MonthRow }) {
  const { cells, unit, direction } = row;
  const title = [direction === 'einspeisung' ? 'Einspeisung' : 'Verbrauch', unit].join(' in ');
  const top = highest(measured(cells));
  return (
    <div className="relative space-y-1.5">
      <div aria-hidden>
        <div className="flex h-20 items-end gap-1 border-b border-border-strong">
          {cells.map((cell) => (
            <Bar key={cell.month} cell={cell} max={top?.value ?? 0} unit={unit} />
          ))}
        </div>
        <div className="flex gap-1 pt-1 text-center text-micro text-tertiary">
          {cells.map(({ month }) => (
            <span key={month} className="flex-1">
              {shortMonth.format(new Date(`${month}-01T00:00`))}
            </span>
          ))}
        </div>
      </div>
      {top ? (
        <p className="text-caption text-secondary">
          {direction === 'einspeisung' ? 'Einspeisung, am meisten' : 'Am meisten'} im{' '}
          {monthLabel(top.month)}: {formatDe(top.value)} {unit}
        </p>
      ) : null}
      <ValueTable title={title} row={row} />
    </div>
  );
}

const textOf = ({ value, state }: MonthCell, unit: string): string =>
  value === null
    ? 'keine Daten'
    : `${formatDe(value)} ${unit}${state === 'partial' ? ', noch unvollständig' : ''}`;

function Bar({ cell, max, unit }: { cell: MonthCell; max: number; unit: string }) {
  const { month, value, state } = cell;
  const share = value === null || max <= 0 ? 0 : Math.max(0, value) / max;
  return (
    <span
      title={`${monthLabel(month)}: ${textOf(cell, unit)}`}
      className="flex h-full flex-1 items-end"
    >
      <span
        style={{ height: `${Math.round(share * 100)}%` }}
        className={cx(
          'w-full rounded-t-[2px]',
          // Ein angefangener Monat ist keine volle Säule.
          state === 'partial' ? 'bg-primary/40' : 'bg-primary',
        )}
      />
    </span>
  );
}

function ValueTable({ title, row }: { title: string; row: MonthRow }) {
  return (
    <div className="sr-only">
      <table>
        <caption>{title} je Monat</caption>
        <thead>
          <tr>
            <th scope="col">Monat</th>
            <th scope="col">Menge</th>
          </tr>
        </thead>
        <tbody>
          {row.cells.map((cell) => (
            <tr key={cell.month}>
              <th scope="row">{monthLabel(cell.month)}</th>
              <td>{textOf(cell, row.unit)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
