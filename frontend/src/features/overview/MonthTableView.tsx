/**
 * Monatstabelle für Übersicht und „Monate“: reine Darstellung, Daten und Adressen
 * kommen von außen. Die Datei heißt nicht `MonthTable.tsx`, weil `./MonthTable` auf
 * Dateisystemen ohne Groß-/Kleinschreibung die Regeln in `monthTable.ts` träfe.
 *
 * Schmal (unter 58rem eigener Breite) steht der Zeilenkopf über den Werten, sonst
 * blieben für zwölf Spalten keine sechs Stellen. Der Kopf klebt am Fenster: Kein
 * Vorfahre darf einen eigenen Überlauf haben.
 */

import { memo } from 'react';

import { cx } from '@/components/ui/cx';

import type { MonthGroup, MonthRow } from './monthTable';
import { MonthTableRow, type SelectRow } from './MonthTableRow';
import { monthKey, monthLabel } from './monthWindow';
import { useNow } from './useOverview';

interface MonthTableProps {
  groups: MonthGroup[];
  months: string[];
  selectedMpId?: number | null;
  /** Beide Funktionen müssen stabil sein, sonst zeichnet jede Eingabe daneben alle Zeilen neu. */
  rowHref: (row: MonthRow) => string;
  /** null = Lücken nicht antippbar (Leser). */
  gapHref: ((row: MonthRow) => string) | null;
  /**
   * Die Ziele wählen nur die Messstelle daneben: Sie ersetzen den Verlaufseintrag und
   * melden, ob per Tastatur gewählt wurde. Muss stabil sein.
   */
  onSelect?: SelectRow | undefined;
}

/** Bis hierhin (Handy) ist Platz für die größere Schrift. */
const MAX_ROOMY_MONTHS = 4;
const ROOMY = 'text-body-sm [--cell-pad:6px]';
/** Schrift und Abstand so, dass „12.345“ ab 591 px Breite in eine von zwölf Spalten passt. */
const DENSE = cx(
  'text-micro font-medium tracking-[-0.02em] [--cell-pad:1px]',
  '@min-[58rem]:text-caption @min-[58rem]:tracking-normal @min-[58rem]:[--cell-pad:2px]',
  '@min-[66rem]:text-body-sm @min-[66rem]:[--cell-pad:6px]',
);

/** Ab sechs Stellen im Monat; damit passt auch „1.234.567“ in die Summe. */
const LONG_FROM = 99_999.5;
const LONG_ROOMY =
  '@max-[21rem]:text-caption @max-[21rem]:tracking-[-0.04em] @max-[21rem]:[--cell-pad:2px]';
const LONG_DENSE = '@max-[42rem]:text-[10px] @max-[42rem]:tracking-[-0.04em]';

/** Die Summe hat bis zu zwei Stellen mehr als ein Monat. */
const ROOMY_TOTAL = 'w-1/4 @min-[58rem]:w-auto';
const DENSE_TOTAL = 'w-14 @min-[42rem]:w-19 @min-[66rem]:w-22';

const hasLongValues = (groups: MonthGroup[]): boolean =>
  groups.some(({ rows }) =>
    rows.some(({ cells }) => cells.some(({ value }) => Math.abs(value ?? 0) >= LONG_FROM)),
  );

const shortMonth = new Intl.DateTimeFormat('de-DE', { month: 'short' });

const monthDate = (month: string): Date => new Date(`${month}-01T00:00`);

/** Je Messstelle nur an der ersten fälligen Zeile. */
const showsDue = (rows: MonthRow[], index: number): boolean =>
  rows.findIndex((row) => row.due && row.mpId === rows[index]?.mpId) === index;

export const MonthTable = memo(function MonthTable(props: MonthTableProps) {
  const { groups, months, selectedMpId = null, rowHref, gapHref, onSelect } = props;
  const roomy = months.length <= MAX_ROOMY_MONTHS;
  return (
    <div className="@container">
      <table
        className={cx(
          'num w-full table-fixed border-separate border-spacing-0 text-label',
          roomy ? ROOMY : DENSE,
          hasLongValues(groups) && (roomy ? LONG_ROOMY : LONG_DENSE),
        )}
      >
        <caption className="sr-only">Verbrauch je Messstelle und Monat</caption>
        <colgroup>
          <col className="w-px @min-[58rem]:w-40 @min-[66rem]:w-52" />
          <col span={months.length} />
          <col className={roomy ? ROOMY_TOTAL : DENSE_TOTAL} />
        </colgroup>
        <MonthHead months={months} />
        {groups.map((group) => (
          <GroupRows
            key={group.key}
            group={group}
            columns={months.length + 2}
            selectedMpId={selectedMpId}
            rowHref={rowHref}
            gapHref={gapHref}
            onSelect={onSelect}
          />
        ))}
      </table>
      <p className="mt-3 max-w-prose text-caption text-tertiary">
        Die Werte sind taggenau verteilt: Der Verbrauch zwischen zwei Ablesungen zählt für jeden Tag
        gleich viel.
      </p>
    </div>
  );
});

type GroupRowsProps = Omit<MonthTableProps, 'groups' | 'months'> & {
  group: MonthGroup;
  columns: number;
};

function GroupRows(props: GroupRowsProps) {
  const { group, columns, selectedMpId, rowHref, gapHref, onSelect } = props;
  return (
    <tbody>
      <tr>
        <th
          scope="rowgroup"
          colSpan={columns}
          className="border-b-hairline border-separator pt-5 pb-1.5 text-left text-body font-bold break-words"
        >
          {group.label}
        </th>
      </tr>
      {group.rows.map((row, index) => (
        <MonthTableRow
          key={row.key}
          row={row}
          selected={!row.virtual && row.mpId === selectedMpId}
          showDue={showsDue(group.rows, index)}
          rowHref={rowHref}
          gapHref={gapHref}
          onSelect={onSelect}
        />
      ))}
    </tbody>
  );
}

function MonthHead({ months }: { months: string[] }) {
  const currentMonth = monthKey(useNow());
  const cell = 'sticky top-(--app-header) z-5 border-b border-border-strong bg-bg py-1.5';
  return (
    <thead>
      <tr className="align-bottom">
        <th scope="col" className={cx(cell, 'text-left font-semibold text-tertiary')}>
          <span className="sr-only @min-[58rem]:not-sr-only">Messstelle</span>
        </th>
        {months.map((month, index) => {
          const current = month === currentMonth;
          return (
            <th
              key={month}
              scope="col"
              className={cx(
                cell,
                'pr-(--cell-pad) text-right',
                current ? 'font-bold text-label' : 'font-semibold text-tertiary',
              )}
            >
              <span aria-hidden>
                {index === 0 || month.endsWith('-01') ? (
                  <span className="block font-medium">{month.slice(0, 4)}</span>
                ) : null}
                <span className={cx('block', current && 'underline underline-offset-4')}>
                  {shortMonth.format(monthDate(month))}
                </span>
              </span>
              <span className="sr-only">
                {monthLabel(month)}
                {current ? ', laufender Monat' : null}
              </span>
            </th>
          );
        })}
        <th
          scope="col"
          className={cx(
            cell,
            'pr-(--cell-pad) text-right font-bold text-label @min-[42rem]:pr-1.5',
          )}
        >
          <span aria-hidden title="Summe des Zeitraums">
            Σ
          </span>
          <span className="sr-only">Summe des Zeitraums</span>
        </th>
      </tr>
    </thead>
  );
}
