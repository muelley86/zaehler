/** Erfassungen ab 768 px: eine Tabelle, die Einzelheiten öffnet die Zeile. */

import { memo } from 'react';

import { TypeBadge, cx } from '@/components/ui';
import { formatDateDe, formatDateTimeDe } from '@/lib/format';

import {
  Delta,
  ExtraIcons,
  KindBadge,
  SelectBox,
  rowSelection,
  type EntryRowsProps,
  type RowSelection,
} from './EntryParts';
import type { EntryItem } from './entryItems';
import { registerText, valueText } from './entryText';

const HEAD = 'border-b border-border-strong pb-1.5 font-semibold text-tertiary';
const CELL = 'border-b-hairline border-separator py-2 align-top';

export function EntryTable({ items, openKey, onOpen, selection }: EntryRowsProps) {
  return (
    <div className="@container">
      <table className="w-full table-fixed border-separate border-spacing-0 text-body-sm text-label">
        <caption className="sr-only">Erfassungen, neueste zuerst</caption>
        <colgroup>
          {selection ? <col className="w-8" /> : null}
          <col className="w-25" />
          <col />
          <col className="w-[16%] @3xl:w-[18%]" />
          <col className="w-28 @3xl:w-36" />
          <col className="w-21 @3xl:w-28" />
          <col className="w-22 @3xl:w-28" />
        </colgroup>
        <thead>
          <tr className="text-left text-caption">
            {selection ? (
              <th scope="col" className={HEAD}>
                <span className="sr-only">Auswahl</span>
              </th>
            ) : null}
            <th scope="col" className={cx(HEAD, 'pl-2')}>
              Datum
            </th>
            <th scope="col" className={HEAD}>
              Messstelle
            </th>
            <th scope="col" className={HEAD}>
              Ort
            </th>
            <th scope="col" className={cx(HEAD, 'text-right')}>
              Stand
            </th>
            <th scope="col" className={cx(HEAD, 'text-right')}>
              Verbrauch
            </th>
            <th scope="col" className={cx(HEAD, 'pr-2 pl-3')}>
              Erfasst von
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <EntryRow
              key={item.key}
              item={item}
              isOpen={item.key === openKey}
              onOpen={onOpen}
              {...rowSelection(selection, item.key)}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

interface EntryRowProps extends RowSelection {
  item: EntryItem;
  isOpen: boolean;
  onOpen: (key: string) => void;
}

const EntryRow = memo(function EntryRow(props: EntryRowProps) {
  const { item, isOpen, onOpen, isSelecting, isSelected, isSelectable, onToggle } = props;
  const { info } = item;
  const author =
    item.kind === 'delivery' ? item.delivery.created_by_username : item.reading.created_by_username;
  const name = (
    <>
      <span className="font-semibold">{info.mpName}</span>{' '}
      <span className="num text-secondary">{registerText(item)}</span>
    </>
  );
  return (
    <tr
      onClick={isSelecting ? undefined : () => onOpen(item.key)}
      className={cx(
        'transition-colors',
        isOpen ? 'bg-primary-soft' : 'hover:bg-fill',
        !isSelecting && 'cursor-pointer',
      )}
    >
      {isSelecting ? (
        <td className={cx(CELL, 'pl-2')}>
          <SelectBox id={`auswahl-${item.key}`} {...{ item, isSelected, isSelectable, onToggle }} />
        </td>
      ) : null}
      <td className={cx(CELL, 'num pr-2 pl-2')} title={formatDateTimeDe(item.at)}>
        {/* Im Auswahlmodus gibt es keine Details, die Uhrzeit trennt dann gleiche Tage. */}
        {isSelecting ? formatDateTimeDe(item.at) : formatDateDe(item.at)}
      </td>
      <td className={cx(CELL, 'pr-3')}>
        <div className="flex items-start gap-2">
          <TypeBadge type={info.mpType} size="sm" className="-my-1 @max-2xl:hidden" />
          <div className="min-w-0 flex-1 break-words">
            {isSelecting ? (
              <label htmlFor={`auswahl-${item.key}`}>{name}</label>
            ) : (
              // Ohne eigenen Handler: Der Klick gilt der Zeile, die Tastatur erreicht sie hierüber.
              <button type="button" aria-pressed={isOpen} className="text-left break-words">
                {name}
              </button>
            )}{' '}
            <KindBadge kind={item.kind} /> <ExtraIcons item={item} />
          </div>
        </div>
      </td>
      <td className={cx(CELL, 'pr-2 break-words hyphens-auto text-secondary')}>
        {info.locationName ?? '–'}
      </td>
      <td className={cx(CELL, 'num text-right')}>
        <span className="font-semibold">{valueText(item)}</span>{' '}
        <span className="text-caption text-tertiary normal-case">{info.unit}</span>
      </td>
      <td className={cx(CELL, 'text-right')}>
        {/* Ein Tank sinkt und wird gefüllt: Das wäre unter „Verbrauch“ falsch. */}
        {info.refillable ? <span className="text-tertiary">–</span> : <Delta item={item} />}
      </td>
      <td className={cx(CELL, 'pr-2 pl-3 break-words text-secondary')}>{author ?? '–'}</td>
    </tr>
  );
});
