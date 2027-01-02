/** Spalte rechts ab 1200 px: die Einzelheiten zum gewählten Eintrag. */

import { useRef } from 'react';

import { useColumnScroll } from '@/features/overview/useColumnScroll';
import type { Me } from '@/lib/types';

import { EntryDetails } from './EntryDetails';
import type { EntryItem } from './entryItems';

interface EntryColumnProps {
  item: EntryItem;
  me: Me | null;
  onEdit: () => void;
  onDeleted: () => void;
}

export function EntryColumn({ item, ...actions }: EntryColumnProps) {
  const box = useRef<HTMLElement>(null);
  useColumnScroll(box, item.key);
  return (
    <aside
      ref={box}
      aria-label="Gewählter Eintrag"
      className="sticky top-4 [scrollbar-width:thin] self-start overflow-y-auto overscroll-contain border-l-hairline border-separator py-1 pr-2 pl-6"
    >
      <EntryDetails key={item.key} item={item} {...actions} />
    </aside>
  );
}
