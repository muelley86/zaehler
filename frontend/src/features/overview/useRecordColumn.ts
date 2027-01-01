/** Ablauf der Spalte: Speichern, Weitergehen, „Rückgängig“ und QR-Codes. */

import { useEffect, useRef } from 'react';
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

import type { OverviewItem } from './monthTable';
import type { ColumnFocus } from './useColumnFocus';
import { useDueWalk } from './useDueWalk';

export interface RecordColumnSource {
  item: OverviewItem;
  all: OverviewItem[];
  due: OverviewItem[];
  now: Date;
  isUpToDate: boolean;
  select: (mpId: number) => void;
  focus: ColumnFocus;
}

/** Code aus Adresse oder Scanner, mit denselben Regeln wie auf der Seite „Erfassen“. */
function useColumnCode(onEnded: (target: number | null) => void) {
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
function useColumnUndo(onUndone: (mpId: number) => void) {
  const userId = useAuth().me?.id ?? null;
  const reopened = useRef(new Set<number>());
  const notices = useUndoNotices(({ mpId }) => {
    reopened.current.add(mpId);
    if (userId !== null) undoSaved(userId, mpId);
    onUndone(mpId);
  });
  return {
    notices,
    isReopened: (mpId: number) => reopened.current.has(mpId),
    forget: (mpId: number) => void reopened.current.delete(mpId),
  };
}

export function useRecordColumn(source: RecordColumnSource) {
  const { item, select, focus } = source;
  const data = useRecordData(item.id);
  const mp = data.points?.find(({ id }) => id === item.id);
  const view: RecordView = mp ? { kind: 'form', mp } : { kind: 'loading' };
  const walk = useDueWalk(source);
  const undo = useColumnUndo(walk.markUndone);
  const code = { ended: (target: number | null) => afterSave.onCodeEnded(target) };
  const { go, qr, pending } = useColumnCode((target) => code.ended(target));

  const isReady = view.kind === 'form' && !pending;
  useEffect(() => {
    if (isReady) focus.arrive();
  }, [item.id, isReady, focus]);

  const afterSave = useMoveOnAfterSave({
    view,
    isReopened: undo.isReopened,
    pending,
    moveOn: ({ keepNotice }) => {
      if (walk.hasStopped) return;
      if (walk.next === null) {
        walk.stop();
        return;
      }
      if (!keepNotice) {
        qr.dismiss();
        focus.expect();
      }
      select(walk.next);
    },
  });

  function handleSaved(group: SavedGroup, message: string) {
    undo.notices.onSaved(group, message);
    // Eine Lieferung ist keine Ablesung: Die Messstelle bleibt offen.
    if (group.readingIds.length + group.itemIds.length === 0) return;
    undo.forget(group.mpId);
    walk.markSaved();
    if (walk.wasDue) afterSave.onSaved(group.mpId);
  }
  function cancelScan() {
    focus.expect();
    qr.cancel();
  }
  function handleScanned(scanned: ScannedQr) {
    qr.dismiss();
    go.toScanned(scanned);
  }
  return {
    ...{ data, view, qr, go, pending, handleSaved, cancelScan, handleScanned },
    undoNotices: undo.notices,
    isAllDone: walk.isAllDone,
    saveLabel: walk.wasDue && walk.next !== null ? 'Speichern und weiter' : 'Speichern',
  };
}
