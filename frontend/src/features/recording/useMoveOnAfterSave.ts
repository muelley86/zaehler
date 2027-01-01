/** Weitergehen nach dem Speichern, auch wenn sich ein Scan damit überschneidet. */

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

import { useAuth } from '@/features/auth/auth-context';
import { useLatestRef } from '@/lib/useLatestRef';

import { isSaving, subscribeForms } from './formStore';
import type { RecordView } from './recordAddress';
import type { Round } from './round';

/** Gespeichert, aber noch nicht weitergegangen. */
interface Saved {
  mpId: number;
  /** Der Hinweis zum Code ist neu: stehen lassen, und der Fokus bleibt, wo er ist. */
  keepNotice: boolean;
}

interface Source {
  view: RecordView;
  round: Round | null;
  /** Ein Code wird gelesen, oder die Adresse wechselt gerade deswegen. */
  pending: boolean;
  moveOn: (saved: Saved) => void;
}

/**
 * Das Speichern merkt nur vor, dass es weitergeht. Gegangen wird, sobald kein Code
 * mehr ansteht und die Messstelle noch offen vor einem liegt. So ist es gleich, in
 * welcher Reihenfolge Antwort, Code und neue Adresse eintreffen.
 */
export function useMoveOnAfterSave({ view, round, pending, moveOn }: Source) {
  const userId = useAuth().me?.id ?? null;
  const [saved, setSaved] = useState<Saved | null>(null);
  const mpId = view.kind === 'form' ? view.mp.id : null;
  // Der Code führte woandershin.
  const isElsewhere = view.kind !== 'loading' && mpId !== saved?.mpId;
  if (saved !== null && !pending && isElsewhere) setSaved(null);

  const go = useLatestRef(() => {
    if (saved === null || saved.mpId !== mpId) return;
    // Inzwischen kann „Rückgängig“ die Messstelle wieder geöffnet haben.
    if (round?.status[mpId] !== 'open') moveOn(saved);
  });
  useEffect(() => {
    if (saved !== null && !pending) go.current();
  }, [saved, pending, go]);

  /** Messstelle, die beim Scheitern des Codes noch gespeichert wurde. */
  const failedDuring = useRef<number | null>(null);
  const saving = useSyncExternalStore(
    subscribeForms,
    () => mpId !== null && isSaving({ userId, mpId }),
  );
  // Läuft nach `onSaved` aus dem Formular: Effekte der Kinder kommen zuerst.
  useEffect(() => {
    if (!saving) failedDuring.current = null;
  }, [saving, mpId]);

  return {
    onSaved: (id: number) => setSaved({ mpId: id, keepNotice: failedDuring.current === id }),
    onCodeFailed: () => {
      failedDuring.current = saving ? mpId : null;
      setSaved((last) => last && { ...last, keepNotice: true });
    },
  };
}
