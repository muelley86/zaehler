/** Löschen am Ende eines Bearbeiten-Dialogs oder einer Detailseite, immer mit Rückfrage. */

import { useEffect, useRef } from 'react';
import { Trash2 } from 'lucide-react';

import { Button, askConfirm } from '@/components/ui';
import { api } from '@/lib/api';

interface DeleteActionProps {
  /** Beschriftet den Knopf, etwa „Eigentümer löschen“. */
  label: string;
  /** Die Rückfrage; nennt den Datensatz. */
  question: string;
  /** Was mit den Daten geschieht, die daran hängen. */
  text?: string;
  path: string;
  onDeleted: () => void;
}

export function DeleteAction({ label, question, text, path, onDeleted }: DeleteActionProps) {
  const isMounted = useRef(false);
  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  async function remove() {
    const deleted = await askConfirm({
      title: question,
      ...(text ? { text } : {}),
      confirmLabel: 'Löschen',
      destructive: true,
      run: () => api.delete<void>(path),
      errorText: 'Löschen fehlgeschlagen.',
    });
    // Wer die Seite inzwischen verlassen hat, soll nicht weggeholt werden.
    if (deleted && isMounted.current) onDeleted();
  }
  return (
    <div className="mt-5 border-t-hairline border-separator pt-4">
      <Button
        variant="danger"
        leftIcon={<Trash2 size={16} aria-hidden />}
        onClick={() => void remove()}
      >
        {label}
      </Button>
    </div>
  );
}
