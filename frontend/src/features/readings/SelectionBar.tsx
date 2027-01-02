/** Mehrfachauswahl: was markiert ist, und das gemeinsame Löschen. */

import { Trash2 } from 'lucide-react';

import { Button, askConfirm, showMessage } from '@/components/ui';
import { api } from '@/lib/api';
import type { BulkDeleteResult } from '@/lib/types';

interface SelectionBarProps {
  selected: ReadonlySet<string>;
  selectable: ReadonlySet<string>;
  onSelect: (next: Set<string>) => void;
  /** Mindestens ein Eintrag ist gelöscht. */
  onDeleted: () => void;
}

const SOURCES = [
  { prefix: 'r-', path: '/readings/bulk-delete' },
  { prefix: 'd-', path: '/deliveries/bulk-delete' },
];

function countText(count: number): string {
  return count === 1 ? '1 Eintrag' : `${count} Einträge`;
}

/** Löscht Stände und Lieferungen. Ein zweiter Versuch wiederholt nur, was noch fehlt. */
function bulkDelete(selected: ReadonlySet<string>) {
  const open = SOURCES.map(({ prefix, path }) => ({
    path,
    ids: [...selected].filter((key) => key.startsWith(prefix)).map((key) => Number(key.slice(2))),
  })).filter(({ ids }) => ids.length > 0);
  let skipped = 0;
  let done = 0;
  return {
    run: async () => {
      for (const { path, ids } of open.slice(done)) {
        const result = await api.post<BulkDeleteResult>(path, { ids });
        skipped += result.skipped.length;
        done += 1;
      }
    },
    hasDeleted: () => done > 0,
    skippedCount: () => skipped,
  };
}

export function SelectionBar({ selected, selectable, onSelect, onDeleted }: SelectionBarProps) {
  const isAllSelected = selectable.size > 0 && [...selectable].every((key) => selected.has(key));

  async function deleteSelected() {
    const deletion = bulkDelete(selected);
    await askConfirm({
      title: `${countText(selected.size)} löschen?`,
      text: 'Das lässt sich nicht rückgängig machen.',
      confirmLabel: 'Löschen',
      destructive: true,
      run: deletion.run,
      errorText: 'Löschen fehlgeschlagen.',
    });
    // Auch nach einem Abbruch: Ein Teil kann schon gelöscht sein.
    if (deletion.hasDeleted()) onDeleted();
    const skipped = deletion.skippedCount();
    if (skipped > 0) {
      await showMessage({
        title: `${countText(skipped)} nicht gelöscht`,
        text: 'Dir fehlt die Berechtigung, oder jemand hat sie schon entfernt.',
      });
    }
  }

  return (
    <div className="sticky top-[calc(var(--app-header)+0.5rem)] z-10 flex flex-wrap items-center gap-2 rounded-card border-hairline border-border-strong bg-surface-solid p-3">
      <span role="status" className="text-body-sm font-semibold text-label">
        {selected.size} ausgewählt
      </span>
      <div className="ml-auto flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          onClick={() => onSelect(new Set(selectable))}
          disabled={selectable.size === 0 || isAllSelected}
        >
          Alle auswählen
        </Button>
        <Button size="sm" onClick={() => onSelect(new Set())} disabled={selected.size === 0}>
          Keine
        </Button>
        <Button
          variant="danger"
          size="sm"
          leftIcon={<Trash2 size={14} aria-hidden />}
          onClick={() => void deleteSelected()}
          disabled={selected.size === 0}
        >
          Löschen ({selected.size})
        </Button>
      </div>
    </div>
  );
}
