/** Weitergehen nach dem Speichern, auch wenn sich ein Scan damit überschneidet. */

import { useEffect, useRef, useState } from 'react';

import { useAuth } from '@/features/auth/auth-context';
import { useLatestRef } from '@/lib/useLatestRef';

import { saveCount } from './formStore';
import type { RecordView } from './recordAddress';

/** Gespeichert, aber noch nicht weitergegangen. */
interface Saved {
  mpId: number;
  /** Der Hinweis zum Code ist neu: stehen lassen, und der Fokus bleibt, wo er ist. */
  keepNotice: boolean;
}

interface Source {
  view: RecordView;
  /** „Rückgängig“ hat die Messstelle inzwischen wieder geöffnet. */
  isReopened: (mpId: number) => boolean;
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
export function useMoveOnAfterSave({ view, isReopened, pending, moveOn }: Source) {
  const userId = useAuth().me?.id ?? null;
  const [saved, setSaved] = useState<Saved | null>(null);
  const mpId = view.kind === 'form' ? view.mp.id : null;
  // Eine andere Messstelle liegt vor einem, etwa nach „Überspringen“.
  const isElsewhere = view.kind !== 'loading' && mpId !== saved?.mpId;
  if (saved !== null && !pending && isElsewhere) setSaved(null);

  const go = useLatestRef(() => {
    if (saved === null || saved.mpId !== mpId) return;
    if (!isReopened(mpId)) moveOn(saved);
  });
  useEffect(() => {
    if (saved !== null && !pending) go.current();
  }, [saved, pending, go]);

  /**
   * Speicherläufe (`saveCount`), bei denen ein Code endete. Ein späteres Speichern
   * hat eine andere Nummer: Aufräumen ist nicht nötig.
   */
  const codeDuring = useRef(new Map<number, { run: number; landed: boolean }>());
  const mark = (id: number, landed: boolean) => {
    const run = saveCount({ userId, mpId: id });
    const before = codeDuring.current.get(id);
    if (before?.run !== run || !before.landed) codeDuring.current.set(id, { run, landed });
  };

  return {
    onSaved: (id: number) => {
      const last = codeDuring.current.get(id);
      const code = last?.run === saveCount({ userId, mpId: id }) ? last : null;
      // Der Benutzer hat inzwischen einen Zähler gescannt: Dort bleibt er.
      if (!code?.landed) setSaved({ mpId: id, keepNotice: code !== null });
    },
    /**
     * `target`: Messstelle, zu der der Code führt, ob gelesen, direkt oder eben
     * zugeordnet; `null`, wenn er gescheitert ist. Mit einem Ziel verfällt das
     * Weitergehen für die gezeigte Messstelle und für das Ziel, auch wenn eine
     * von beiden noch speichert.
     */
    onCodeEnded: (target: number | null) => {
      if (mpId !== null) mark(mpId, target !== null);
      if (target !== null) mark(target, true);
      setSaved((last) => (target !== null || last === null ? null : { ...last, keepNotice: true }));
    },
  };
}
