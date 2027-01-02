/** Ablauf der Spalte: Speichern, Weitergehen, „Rückgängig“ und QR-Codes. */

import { useEffect, useLayoutEffect, useRef } from 'react';
import { useLocation, useSearchParams } from 'react-router';

import { HOME_PATH } from '@/components/shell/navItems';
import { useAuth } from '@/features/auth/auth-context';
import type { RecordView } from '@/features/recording/recordAddress';
import type { SavedGroup } from '@/features/recording/RecordPanel';
import { undoSaved } from '@/features/recording/round';
import { useCodeNavigation } from '@/features/recording/useCodeNavigation';
import { useMoveOnAfterSave } from '@/features/recording/useMoveOnAfterSave';
import { useQrToken } from '@/features/recording/useQrToken';
import { useRecordData } from '@/features/recording/useRecordData';
import { useUndoNotices } from '@/features/recording/useUndoNotices';
import type { ScannedQr } from '@/features/scanner/parseScannedUrl';

import type { ColumnFocus } from './useColumnFocus';
import { useDueWalk, type DueWalkSource } from './useDueWalk';

export interface RecordColumnSource extends DueWalkSource {
  select: (mpId: number) => void;
  focus: ColumnFocus;
}

type CodeEnded = (target: number | null) => void;
type Code = ReturnType<typeof useColumnCode>;

/** Code aus Adresse oder Scanner, mit denselben Regeln wie auf der Seite „Erfassen“. */
function useColumnCode(onEnded: CodeEnded) {
  const [params] = useSearchParams();
  const state: unknown = useLocation().state;
  const go = useCodeNavigation({
    path: HOME_PATH,
    params,
    step: { replace: true, state },
    onLanded: onEnded,
  });
  const qr = useQrToken({ onResolved: go.toResolved, onFailed: () => onEnded(null) });
  return { go, qr, pending: qr.pending || go.leaving };
}

/** „Rückgängig“: Der Zähler ist wieder offen, auch in einem Rundgang vom Handy. */
function useColumnUndo(onUndone: () => void) {
  const userId = useAuth().me?.id ?? null;
  const reopened = useRef(new Set<number>());
  const notices = useUndoNotices(({ mpId }) => {
    reopened.current.add(mpId);
    if (userId !== null) undoSaved(userId, mpId);
    onUndone();
  });
  return {
    notices,
    isReopened: (mpId: number) => reopened.current.has(mpId),
    forget: (mpId: number) => void reopened.current.delete(mpId),
  };
}

type Walk = ReturnType<typeof useDueWalk>;

interface MoveOnSource extends Pick<RecordColumnSource, 'select' | 'focus'> {
  view: RecordView;
  walk: Walk;
  isReopened: (mpId: number) => boolean;
}

/** Code und Weitergehen brauchen einander: Ein Code hält das Weitergehen auf und beendet es. */
function useCodeAndMoveOn({ view, walk, isReopened, select, focus }: MoveOnSource) {
  const codeEnded = useRef<CodeEnded>(() => {});
  const code = useColumnCode((target) => codeEnded.current(target));
  const { onSaved, onCodeEnded } = useMoveOnAfterSave({
    view,
    isReopened,
    pending: code.pending,
    moveOn: ({ keepNotice }) => {
      if (walk.hasStopped) return;
      if (walk.next === null) {
        walk.stop();
        return;
      }
      if (!keepNotice) {
        code.qr.dismiss();
        focus.expect();
      }
      select(walk.next);
    },
  });
  useLayoutEffect(() => {
    codeEnded.current = onCodeEnded;
  });
  return { code, onSaved };
}

/** Knöpfe zum Scannen. */
const scanHandlers = ({ qr, go }: Code, focus: ColumnFocus) => ({
  cancelScan: () => {
    focus.expect();
    qr.cancel();
  },
  handleScanned: (scanned: ScannedQr) => {
    qr.dismiss();
    go.toScanned(scanned);
  },
});

export function useRecordColumn(source: RecordColumnSource) {
  const { item, select, focus } = source;
  const data = useRecordData(item.id);
  const mp = data.points?.find(({ id }) => id === item.id);
  const view: RecordView = mp ? { kind: 'form', mp } : { kind: 'loading' };
  const walk = useDueWalk(source);
  const undo = useColumnUndo(walk.restart);
  const { isReopened } = undo;
  const { code, onSaved } = useCodeAndMoveOn({ view, walk, isReopened, select, focus });

  const isReady = view.kind === 'form' && !code.pending;
  useEffect(() => {
    if (isReady) focus.arrive();
  }, [item.id, isReady, focus]);

  function handleSaved(group: SavedGroup, message: string) {
    undo.notices.onSaved(group, message);
    // Eine Lieferung ist keine Ablesung: Die Messstelle bleibt offen.
    if (group.readingIds.length + group.itemIds.length === 0) return;
    undo.forget(group.mpId);
    walk.restart();
    if (walk.wasDue) onSaved(group.mpId);
  }
  return {
    ...{ data, view, handleSaved },
    ...code,
    ...scanHandlers(code, focus),
    undoNotices: undo.notices,
    isAllDone: walk.isAllDone,
    saveLabel: walk.wasDue && walk.next !== null ? 'Speichern und weiter' : 'Speichern',
  };
}
