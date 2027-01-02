/** Dialog zu einem Eintrag: erst die Einzelheiten, nach „Bearbeiten“ das Formular. */

import { useEffect, useRef, useState, type ReactNode } from 'react';

import { Sheet } from '@/components/ui';
import type { Me } from '@/lib/types';

import { DeliveryEditForm } from './DeliveryEditForm';
import { EntryDetails } from './EntryDetails';
import type { EntryItem } from './entryItems';
import { ReadingEditForm } from './ReadingEditForm';

interface EntrySheetProps {
  /** `null` = geschlossen. */
  item: EntryItem | null;
  editing: boolean;
  me: Me | null;
  onEdit: () => void;
  onCancelEdit: () => void;
  onClose: () => void;
  /** Gespeichert oder gelöscht. */
  onChanged: () => void;
}

export function EntrySheet(props: EntrySheetProps) {
  const { item, editing, me, onEdit, onCancelEdit, onClose, onChanged } = props;
  const [busy, setBusy] = useState(false);
  const noun = item?.kind === 'delivery' ? 'Lieferung' : 'Erfassung';
  return (
    <Sheet
      open={item !== null}
      onClose={() => {
        if (!busy) onClose();
      }}
      dismissible={!busy}
      title={editing ? `${noun} bearbeiten` : noun}
    >
      {item === null ? null : (
        <KeepFocus contentKey={`${item.key} ${editing}`}>
          {editing ? (
            <EditForm
              key={item.key}
              item={item}
              onSaved={onChanged}
              onCancel={onCancelEdit}
              {...{ busy, setBusy }}
            />
          ) : (
            <EntryDetails
              key={item.key}
              item={item}
              me={me}
              onEdit={onEdit}
              onDeleted={onChanged}
            />
          )}
        </KeepFocus>
      )}
    </Sheet>
  );
}

function EditForm({
  item,
  ...form
}: {
  item: EntryItem;
  onSaved: () => void;
  onCancel: () => void;
  busy: boolean;
  setBusy: (busy: boolean) => void;
}) {
  return item.kind === 'delivery' ? (
    <DeliveryEditForm item={item} {...form} />
  ) : (
    <ReadingEditForm item={item} {...form} />
  );
}

/** Beim Wechsel verschwindet der Knopf unter dem Fokus; der bleibt dann im Dialog. */
function KeepFocus({ contentKey, children }: { contentKey: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const shown = useRef(contentKey);
  useEffect(() => {
    if (shown.current === contentKey) return;
    shown.current = contentKey;
    box.current?.focus();
  }, [contentKey]);
  return (
    <div ref={box} tabIndex={-1} className="focus-visible:outline-none">
      {children}
    </div>
  );
}
