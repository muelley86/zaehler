/** Übersicht am Handy: alle Messstellen nach Standort, eine Zeile je Messstelle. */

import type { DashboardVirtualMeasuringPoint } from '@/lib/types';

import { isItemDue, latestReadingAt } from './dueOrder';
import { VIRTUAL_LABEL, byName, groupByLocation, type OverviewItem } from './monthTable';
import { PointRow, PointSection } from './PointRows';
import type { RowTarget } from './rowLinks';
import { useNow } from './useOverview';

interface DueListProps {
  items: OverviewItem[];
  virtualItems: DashboardVirtualMeasuringPoint[];
  rowHref: (row: RowTarget) => string;
}

export function DueList({ items, virtualItems, rowHref }: DueListProps) {
  const now = useNow();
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
              due={isItemDue(item, now)}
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
