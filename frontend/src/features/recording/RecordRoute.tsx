/** Ab 1200 px ist Erfassen die Spalte der Übersicht: `/erfassen` führt dorthin. */

import { useLayoutEffect } from 'react';
import type { ReactNode } from 'react';
import { Navigate, useSearchParams } from 'react-router';

import { HOME_PATH } from '@/components/shell/navItems';
import { useAuth } from '@/features/auth/auth-context';
import { useIsWide } from '@/lib/useMediaQuery';

import { keepForm } from './formStore';
import { parseMpId, samePointOn } from './recordAddress';

export function RecordRoute({ children }: { children: ReactNode }) {
  return useIsWide() ? <ToOverview /> : children;
}

function ToOverview() {
  const userId = useAuth().me?.id ?? null;
  const [params] = useSearchParams();
  const mpId = parseMpId(params.get('mp'));
  // Vor dem Aufräumen der Seite, die gerade verschwindet.
  useLayoutEffect(() => {
    if (mpId !== null) keepForm({ userId, mpId });
  }, [userId, mpId]);
  return <Navigate to={samePointOn(HOME_PATH, params)} replace />;
}
