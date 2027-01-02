/** Eine Zeile der Monatstabelle: Zeilenkopf, Monate und das Band der Lücken. */

import { memo, type MouseEvent } from 'react';
import { Link, type LinkProps } from 'react-router';

import { cx } from '@/components/ui/cx';
import { TypeBadge } from '@/components/ui';

import type { MonthRow } from './monthTable';
import { GapBand, MonthValue, OpenMonth, RowTotal } from './MonthTableCells';

export type SelectRow = (mpId: number, byKeyboard: boolean) => void;

interface MonthTableRowProps {
  row: MonthRow;
  selected: boolean;
  showDue: boolean;
  rowHref: (row: MonthRow) => string;
  gapHref: ((row: MonthRow) => string) | null;
  onSelect?: SelectRow | undefined;
}

/** Enter auf einem Link kommt als Klick ohne Zeiger (`detail` 0) an. */
function selecting(row: MonthRow, onSelect: SelectRow | undefined): Partial<LinkProps> {
  if (!onSelect || row.virtual) return {};
  return {
    replace: true,
    onClick: ({ detail, metaKey, ctrlKey, shiftKey }: MouseEvent) => {
      // Öffnet einen neuen Tab; hier ändert sich nichts.
      if (metaKey || ctrlKey || shiftKey) return;
      onSelect(row.mpId, detail === 0);
    },
  };
}

/** Schmal liegt der Zeilenkopf in diesem Streifen über den Werten. */
const CELL =
  'border-b-hairline border-separator p-0 pt-10 align-middle md:pt-8 @min-[58rem]:py-0.5';

export const MonthTableRow = memo(function MonthTableRow(props: MonthTableRowProps) {
  const { row, selected, showDue, rowHref, gapHref, onSelect } = props;
  const link = selecting(row, onSelect);
  const gapTo = gapHref?.(row) ?? null;
  const gaps = row.cells.filter((cell) => cell.state === 'gap').length;
  const firstGap = row.cells.findIndex((cell) => cell.state === 'gap');
  const firstOpen = row.cells.findIndex((cell) => cell.state === 'open');

  return (
    <tr className={cx(selected && 'outline-2 -outline-offset-2 outline-primary')}>
      <RowHead row={row} href={rowHref(row)} link={link} selected={selected} showDue={showDue} />
      {row.cells.map((cell, index) => {
        if (cell.state === 'gap') {
          // Lücken hängen immer zusammen: eine Zelle über alle fehlenden Monate.
          return index === firstGap ? (
            <td key={cell.month} colSpan={gaps} className={CELL}>
              <GapBand name={row.name} to={gapTo} link={link} />
            </td>
          ) : null;
        }
        return (
          <td key={cell.month} className={CELL}>
            {cell.state === 'open' ? (
              <OpenMonth
                name={row.name}
                month={cell.month}
                to={gapTo}
                link={link}
                tabbable={index === firstOpen}
              />
            ) : (
              <MonthValue cell={cell} unit={row.unit} lastReadingAt={row.lastReadingAt} />
            )}
          </td>
        );
      })}
      <td className={CELL}>
        <RowTotal row={row} />
      </td>
    </tr>
  );
});

interface RowHeadProps {
  row: MonthRow;
  href: string;
  link: Partial<LinkProps>;
  selected: boolean;
  showDue: boolean;
}

function RowHead({ row, href, link, selected, showDue }: RowHeadProps) {
  return (
    <th
      scope="row"
      className="relative border-b-hairline border-separator p-0 text-left align-middle font-medium tracking-normal @min-[58rem]:static"
    >
      <div className="row-head absolute top-0 left-0 flex h-10 w-[100cqw] items-center gap-2 px-1 text-caption md:h-8 @min-[58rem]:static @min-[58rem]:h-auto @min-[58rem]:w-auto @min-[58rem]:py-1">
        <TypeBadge type={row.type} size="sm" />
        <div className="flex min-w-0 flex-1 items-center gap-x-2 @min-[58rem]:flex-wrap">
          <Link
            {...link}
            to={href}
            title={row.name}
            aria-current={selected ? 'true' : undefined}
            className={cx(
              'flex min-h-10 min-w-0 items-center text-body-sm leading-4 text-label hover:underline md:min-h-8 @min-[58rem]:min-h-6 @min-[58rem]:basis-full',
              selected ? 'font-bold' : 'font-semibold',
            )}
          >
            <span className="line-clamp-2 min-w-0 break-words hyphens-auto @min-[58rem]:line-clamp-none">
              {row.name}
            </span>
          </Link>
          {row.unit ? <span className="shrink-0 text-tertiary">{row.unit}</span> : null}
          {row.direction === 'einspeisung' ? (
            <span className="shrink-0 text-secondary">Einspeisung</span>
          ) : null}
          {showDue ? <span className="shrink-0 font-semibold text-warning">Fällig</span> : null}
        </div>
      </div>
    </th>
  );
}
