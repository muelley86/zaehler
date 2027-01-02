/** Kleinteile, die Zeile, Tabelle und Details gemeinsam haben. */

import { ImageIcon, StickyNote } from 'lucide-react';

import { cx } from '@/components/ui';

import { deltaText, entryName, isSuspicious } from './entryText';
import type { EntryItem } from './entryItems';

/** Was Liste und Tabelle über Auswahl und offenen Eintrag wissen. */
export interface EntryRowsProps {
  items: readonly EntryItem[];
  openKey: string | null;
  onOpen: (key: string) => void;
  /** `null`, solange nichts ausgewählt wird. */
  selection: EntrySelection | null;
}

export interface EntrySelection {
  selected: ReadonlySet<string>;
  selectable: ReadonlySet<string>;
  onToggle: (key: string) => void;
}

/** Auswahl einer Zeile als einfache Werte: So zeichnet ein Häkchen nur seine eigene Zeile neu. */
export interface RowSelection {
  isSelecting: boolean;
  isSelected: boolean;
  isSelectable: boolean;
  onToggle: ((key: string) => void) | undefined;
}

export function rowSelection(selection: EntrySelection | null, key: string): RowSelection {
  return {
    isSelecting: selection !== null,
    isSelected: selection?.selected.has(key) ?? false,
    isSelectable: selection?.selectable.has(key) ?? false,
    onToggle: selection?.onToggle,
  };
}

export function KindBadge({ kind }: { kind: EntryItem['kind'] }) {
  if (kind === 'reading') return null;
  return (
    <span className="inline-block rounded-badge bg-fill px-1.5 text-caption font-medium text-secondary">
      {kind === 'delivery' ? 'Lieferung' : 'Korrektur'}
    </span>
  );
}

/** Zeigt, dass es in den Details Fotos oder eine Notiz gibt. */
export function ExtraIcons({ item }: { item: EntryItem }) {
  const photoCount = item.kind === 'delivery' ? 0 : item.reading.photos.length;
  const note = item.kind === 'delivery' ? item.delivery.note : item.reading.note;
  if (photoCount === 0 && !note) return null;
  return (
    <span className="inline-flex shrink-0 items-center gap-1 text-tertiary">
      {photoCount > 0 ? (
        <ImageIcon size={14} role="img" aria-label={photoCount === 1 ? 'Foto' : 'Fotos'} />
      ) : null}{' '}
      {note ? <StickyNote size={14} role="img" aria-label="Notiz" /> : null}
    </span>
  );
}

export function Delta({ item, withUnit = false }: { item: EntryItem; withUnit?: boolean }) {
  const text = deltaText(item);
  if (text === null) return null;
  return (
    <span
      data-testid="entry-delta"
      className={cx('num', isSuspicious(item) ? 'font-semibold text-danger' : 'text-secondary')}
    >
      {text}
      {withUnit ? ` ${item.info.unit}` : null}
    </span>
  );
}

export function SelectBox({
  id,
  item,
  isSelected,
  isSelectable,
  onToggle,
}: {
  id?: string;
  item: EntryItem;
} & Pick<RowSelection, 'isSelected' | 'isSelectable' | 'onToggle'>) {
  return (
    <input
      id={id}
      type="checkbox"
      checked={isSelected}
      disabled={!isSelectable}
      onChange={() => onToggle?.(item.key)}
      aria-label={`${entryName(item)} auswählen`}
      className="h-5 w-5 shrink-0 accent-primary disabled:opacity-30 md:h-4 md:w-4"
    />
  );
}
