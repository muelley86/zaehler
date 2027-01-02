/**
 * Meldungen nach dem Speichern samt „Rückgängig“, gehalten von der Seite: Der
 * Ausgang des Löschens hängt nicht daran, ob seine Meldung noch zu sehen ist.
 */

import { useCallback, useState } from 'react';

import { useAuth } from '@/features/auth/auth-context';
import { refreshOverview } from '@/features/overview/overviewStore';
import { useLatestRef } from '@/lib/useLatestRef';

import { forgetReport, userGuard } from './formStore';
import type { SavedGroup } from './RecordPanel';
import { saveCount } from './saveCounts';
import { forgetStored } from './savedMarks';
import { undoSave } from './undoSave';
import type { UndoResult } from './undoSave';
import { READINGS_CHANGED_EVENT } from './useRecordData';

export interface Notice {
  /** Zählt die Meldungen: IDs taugen nicht, SQLite vergibt gelöschte neu. */
  nr: number;
  userId: number | null;
  group: SavedGroup;
  message: string;
  /** Stand von `saveCount`, um ein späteres Speichern zu erkennen. */
  saves: number;
  phase: 'offer' | 'busy' | 'done' | 'failed';
  result: string | null;
}

interface State {
  nr: number;
  current: Notice | null;
  /** Ersetzte Fehlschläge; sie bleiben bis zum Schließen. */
  late: Notice[];
}

const MAYBE_ARRIVED =
  'Aus der Warteschlange entfernt. Die Verbindung brach beim Senden ab: Prüfe in den Erfassungen, ob der Stand schon angekommen ist.';

/** Nichts zurückgeholt, alles schon gesendet: am Server oder noch in der Warteschlange. */
function sentText(failed: number, waiting: number): string {
  if (waiting === 0) {
    return failed === 1
      ? 'Der Eintrag ist schon übertragen. Lösche ihn in den Erfassungen.'
      : 'Die Einträge sind schon übertragen. Lösche sie in den Erfassungen.';
  }
  return failed === 1
    ? 'Der Eintrag wurde schon gesendet und wartet unter „Synchronisierung“. Verwirf ihn dort und prüfe die Erfassungen.'
    : 'Die Einträge wurden schon gesendet und warten unter „Synchronisierung“. Verwirf sie dort und prüfe die Erfassungen.';
}

function resultText({ removed, maybeArrived, failed, sending, waiting }: UndoResult): string {
  if (failed === 0) return maybeArrived > 0 ? MAYBE_ARRIVED : 'Rückgängig gemacht.';
  const total = removed + failed;
  if (sending === total && (waiting === 0 || waiting === total)) return sentText(failed, waiting);
  if (total === 1) return 'Der Stand ließ sich nicht löschen. Prüfe die Erfassungen.';
  const verb = failed === 1 ? 'ließ' : 'ließen';
  const places = waiting > 0 ? '„Synchronisierung“ und die Erfassungen' : 'die Erfassungen';
  const also = maybeArrived > 0 ? ', auch ob ein entfernter Stand doch angekommen ist' : '';
  return `${failed} von ${total} Ständen ${verb} sich nicht löschen. Prüfe ${places}${also}.`;
}

/** Ist die Meldung ersetzt, zählt nur noch ein Fehlschlag. */
function settle(state: State, notice: Notice): State {
  if (state.current?.nr === notice.nr) return { ...state, current: notice };
  return notice.phase === 'failed' ? { ...state, late: [...state.late, notice] } : state;
}

/** Ein neues Speichern ersetzt die Meldung, einen Fehlschlag aber nicht. */
function replace(state: State, fresh: Notice | null): State {
  const { current, late } = state;
  const kept = current?.phase === 'failed' ? [...late, current] : late;
  return { nr: state.nr + 1, current: fresh, late: kept };
}

/** Ein Rest am Server behält seinen Hinweis, ein späteres Speichern seine eigenen. */
function reload({ userId, group, saves }: Notice, { removed, failed }: UndoResult): void {
  if (removed === 0) return;
  const key = { userId, mpId: group.mpId };
  if (failed === 0 && saveCount(key) === saves) forgetReport(key);
  window.dispatchEvent(new Event(READINGS_CHANGED_EVENT));
  void refreshOverview();
}

/** `onUndone`: Alles aus diesem Erfassen ist gelöscht, und es kam kein neues dazu. */
export function useUndoNotices(onUndone?: (group: SavedGroup) => void) {
  const userId = useAuth().me?.id ?? null;
  const [state, setState] = useState<State>({ nr: 0, current: null, late: [] });

  /** Eine Lieferung (leere Listen) lässt sich nicht zurücknehmen. */
  const onSaved = useCallback(
    (group: SavedGroup, message: string) => {
      const saves = saveCount({ userId, mpId: group.mpId });
      const empty = group.readingIds.length + group.itemIds.length === 0;
      setState((last) => {
        const nr = last.nr + 1;
        const fresh = { nr, userId, group, message, saves, phase: 'offer', result: null } as const;
        return replace(last, empty ? null : fresh);
      });
    },
    [userId],
  );

  const undone = useLatestRef(onUndone);
  const undo = useCallback(
    async (notice: Notice) => {
      const guard = userGuard(notice.userId);
      setState((last) => settle(last, { ...notice, phase: 'busy' }));
      const outcome = await undoSave(notice.group, guard.isCurrent);
      const outdated = !guard.isCurrent();
      guard.end();
      if (outdated) return;
      // Auch ein vielleicht angekommener Stand braucht noch einen Blick: Die Meldung bleibt.
      const isDone = outcome.failed + outcome.maybeArrived === 0;
      const phase = isDone ? 'done' : 'failed';
      setState((last) => settle(last, { ...notice, phase, result: resultText(outcome) }));
      const key = { userId: notice.userId, mpId: notice.group.mpId };
      if (outcome.failed === 0 && saveCount(key) === notice.saves) {
        forgetStored(key.userId, key.mpId);
        undone.current?.(notice.group);
      }
      reload(notice, outcome);
    },
    [undone],
  );

  const dismiss = useCallback((nr: number) => {
    setState((last) => ({
      ...last,
      current: last.current?.nr === nr ? null : last.current,
      late: last.late.filter((notice) => notice.nr !== nr),
    }));
  }, []);

  const { current, late } = state;
  const all = current ? [...late, current] : late;
  const notices = all.filter((notice) => notice.userId === userId);
  return { notices, onSaved, undo, dismiss };
}
