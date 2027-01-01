/**
 * Unter 1200 px gibt es keine Spalte: Eine angefangene Erfassung zieht auf die Seite
 * „Erfassen“ um, ein anstehender Code ebenso. Den Rückweg geht `RecordRoute`.
 */

import { useEffect, useLayoutEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import { RECORD_PATH } from '@/components/shell/navItems';
import { useAuth } from '@/features/auth/auth-context';
import { hasUnsaved, keepForm, wasLeft } from '@/features/recording/formStore';
import { samePointOn } from '@/features/recording/recordAddress';
import { canRecord } from '@/lib/permissions';
import { useLatestRef } from '@/lib/useLatestRef';
import { useIsWide } from '@/lib/useMediaQuery';

export function useMoveToRecordPage(mpId: number | null): void {
  const { me } = useAuth();
  const isWide = useIsWide();
  const navigate = useNavigate();
  const [params] = useSearchParams();

  const move = useLatestRef((opened: boolean) => {
    if (isWide || !canRecord(me)) return;
    const key = mpId === null ? null : { userId: me?.id ?? null, mpId };
    // Wer mit „Zurück“ vom Formular kommt, will auf die Übersicht.
    const unsaved = key !== null && hasUnsaved(key) && !(opened && wasLeft(key));
    if (!unsaved && !params.has('token')) return;
    const target = new URLSearchParams(params);
    if (key !== null) {
      keepForm(key);
      target.set('mp', String(key.mpId));
    }
    void navigate(samePointOn(RECORD_PATH, target), { replace: true });
  });

  // Schmaler geworden: vor dem Aufräumen der Spalte, die gerade verschwindet.
  const wasWide = useRef(isWide);
  useLayoutEffect(() => {
    if (wasWide.current && !isWide) move.current(false);
    wasWide.current = isWide;
  }, [isWide, move]);
  // Direkt geöffnet oder neu geladen.
  useEffect(() => move.current(true), [move]);
}
