/** Erfassungen am Handy: eine Zeile je Eintrag, nach Tagen gruppiert. */

import { memo, useMemo } from 'react';

import { TypeBadge, cx } from '@/components/ui';
import { formatDateTimeDe } from '@/lib/format';

import {
  Delta,
  ExtraIcons,
  KindBadge,
  SelectBox,
  rowSelection,
  type EntryRowsProps,
} from './EntryParts';
import { dayLabel, groupByDay, type EntryItem } from './entryItems';
import { registerText, valueText } from './entryText';

export function EntryList({ items, onOpen, selection }: EntryRowsProps) {
  const days = useMemo(() => groupByDay(items), [items]);
  return (
    <div className="space-y-4">
      {days.map(([day, entries]) => (
        <section key={day} aria-label={dayLabel(day)}>
          <h2 className="border-b border-separator pb-1 text-body-sm font-semibold text-secondary">
            {dayLabel(day)}
          </h2>
          <ul className="divide-y divide-separator">
            {entries.map((item) => (
              <li key={item.key}>
                {selection ? (
                  <label
                    className={cx(ROW, selection.selectable.has(item.key) && 'cursor-pointer')}
                  >
                    <SelectBox item={item} {...rowSelection(selection, item.key)} />
                    <RowContent item={item} />
                  </label>
                ) : (
                  <button
                    type="button"
                    onClick={() => onOpen(item.key)}
                    className={cx(ROW, 'hover:bg-fill active:bg-fill')}
                  >
                    <TypeBadge type={item.info.mpType} />
                    <RowContent item={item} />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

const ROW = 'flex min-h-14 w-full items-center gap-3 py-2 text-left transition-colors';

/** Die Leerzeichen zwischen den Blöcken trennen die Wörter für Vorleseprogramme. */
const RowContent = memo(function RowContent({ item }: { item: EntryItem }) {
  const { info } = item;
  return (
    <>
      <span className="min-w-0 flex-1">
        <span className="block text-body font-semibold break-words text-label">
          {info.mpName}{' '}
          <span className="num text-body-sm font-normal text-secondary">{registerText(item)}</span>
        </span>{' '}
        <span className="flex items-center gap-1.5 text-caption text-tertiary">
          <KindBadge kind={item.kind} />{' '}
          <span className="truncate">
            <span className="num">{formatDateTimeDe(item.at)}</span>
            {info.locationName ? `, ${info.locationName}` : null}
          </span>{' '}
          <ExtraIcons item={item} />
        </span>
      </span>{' '}
      <span className="shrink-0 text-right">
        <span className="num block text-body font-semibold text-label">
          {valueText(item)}{' '}
          <span className="text-caption font-normal text-tertiary normal-case">{info.unit}</span>
        </span>{' '}
        <span className="block text-caption">
          <Delta item={item} />
        </span>
      </span>
    </>
  );
});
