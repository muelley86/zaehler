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
 * welcher Reihenfolge Antwort, Code und neue Adresse eintreffen. Führt ein Code zu
 * einer Messstelle, verfällt das Weitergehen: Der gescannte Zähler bleibt offen.
 */
export function useMoveOnAfterSave({ view, round, pending, moveOn }: Source) {
  const userId = useAuth().me?.id ?? null;
  const [saved, setSaved] = useState<Saved | null>(null);
  const mpId = view.kind === 'form' ? view.mp.id : null;
  // Eine andere Messstelle liegt vor einem, etwa nach „Überspringen“.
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

  /** Ein Code endete, während diese Messstelle noch speicherte. */
  const codeDuring = useRef<{ mpId: number; landed: boolean } | null>(null);
  const saving = useSyncExternalStore(
    subscribeForms,
    () => mpId !== null && isSaving({ userId, mpId }),
  );
  // Läuft nach `onSaved` aus dem Formular: Effekte der Kinder kommen zuerst.
  useEffect(() => {
    if (!saving) codeDuring.current = null;
  }, [saving, mpId]);

  return {
    onSaved: (id: number) => {
      const code = codeDuring.current?.mpId === id ? codeDuring.current : null;
      // Der Benutzer hat inzwischen einen Zähler gescannt: Dort bleibt er.
      if (!code?.landed) setSaved({ mpId: id, keepNotice: code !== null });
    },
    /**
     * `landed`: Der Code, auch ein direkter oder eben zugeordneter, führt zu einer
     * Messstelle. Damit verfällt das Weitergehen, selbst wenn es dieselbe ist.
     */
    onCodeEnded: (landed: boolean) => {
      const during = codeDuring.current;
      if (saving && mpId !== null && !during?.landed) codeDuring.current = { mpId, landed };
      setSaved((last) => (landed || last === null ? null : { ...last, keepNotice: true }));
    },
  };
}
