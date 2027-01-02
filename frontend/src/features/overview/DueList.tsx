/** Übersicht am Handy: alle Messstellen nach Standort, eine Zeile je Messstelle. */

import type { DashboardVirtualMeasuringPoint } from '@/lib/types';

import { latestReadingAt } from './dueOrder';
import { VIRTUAL_LABEL, byName, groupByLocation, type OverviewItem } from './monthTable';
import { PointRow, PointSection } from './PointRows';
import type { RowTarget } from './rowLinks';

interface DueListProps {
  items: OverviewItem[];
  virtualItems: DashboardVirtualMeasuringPoint[];
  /** Dieselbe Regel wie im Kopf, siehe `useOpenPoints`. */
  isDue: (item: OverviewItem) => boolean;
  rowHref: (row: RowTarget) => string;
}

export function DueList({ items, virtualItems, isDue, rowHref }: DueListProps) {
  return (
    <div className="space-y-6">
      {groupByLocation(items).map((group) => (
        <PointSection key={group.key} title={group.label}>
          {group.items.map((item) => (
            <PointRow
              key={item.id}
              to={rowHref({ mpId: item.id, virtual: false })}
              type={item.type}
              name={item.name}
              lastAt={latestReadingAt(item)}
              due={isDue(item)}
            />
          ))}
        </PointSection>
      ))}
      {virtualItems.length > 0 ? (
        <PointSection title={VIRTUAL_LABEL}>
          {byName(virtualItems).map(({ id, type, name }) => (
            <PointRow key={id} to={rowHref({ mpId: id, virtual: true })} type={type} name={name} />
          ))}
        </PointSection>
      ) : null}
    </div>
  );
}
