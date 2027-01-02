/**
 * Monatstabelle für Übersicht und „Monate“: reine Darstellung, Daten und Adressen
 * kommen von außen. Die Datei heißt nicht `MonthTable.tsx`, weil `./MonthTable` auf
 * Dateisystemen ohne Groß-/Kleinschreibung die Regeln in `monthTable.ts` träfe.
 *
 * Schmal (unter 52rem eigener Breite) steht der Zeilenkopf über den Werten, sonst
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
/** Schrift und Abstand so, dass „123.456“ ab 591 px Breite in eine von zwölf Spalten passt. */
const DENSE = cx(
  'text-micro font-medium tracking-[-0.02em] [--cell-pad:1px]',
  '@min-[52rem]:text-caption @min-[52rem]:tracking-normal @min-[52rem]:[--cell-pad:2px]',
  '@5xl:text-body-sm @5xl:[--cell-pad:6px]',
);

const shortMonth = new Intl.DateTimeFormat('de-DE', { month: 'short' });

const monthDate = (month: string): Date => new Date(`${month}-01T00:00`);

/** Je Messstelle nur an der ersten fälligen Zeile. */
const showsDue = (rows: MonthRow[], index: number): boolean =>
  rows.findIndex((row) => row.due && row.mpId === rows[index]?.mpId) === index;

export const MonthTable = memo(function MonthTable(props: MonthTableProps) {
  const { groups, months, selectedMpId = null, rowHref, gapHref, onSelect } = props;
  return (
    <div className="@container">
      <table
        className={cx(
          'num w-full table-fixed border-separate border-spacing-0 text-label',
          months.length <= MAX_ROOMY_MONTHS ? ROOMY : DENSE,
        )}
      >
        <caption className="sr-only">Verbrauch je Messstelle und Monat</caption>
        <colgroup>
          <col className="w-px @min-[52rem]:w-40 @5xl:w-52" />
          <col span={months.length} />
        </colgroup>
        <MonthHead months={months} />
        {groups.map((group) => (
          <GroupRows
            key={group.key}
            group={group}
            columns={months.length + 1}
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
          <span className="sr-only @min-[52rem]:not-sr-only">Messstelle</span>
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
      </tr>
    </thead>
  );
}
