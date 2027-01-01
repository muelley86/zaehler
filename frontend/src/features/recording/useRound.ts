import { useMemo, useSyncExternalStore } from 'react';

import { parseRound, readRound, subscribeRound } from './round';
import type { Round } from './round';

/** Der gespeicherte Rundgang; neue Objekte nur bei einer Änderung. */
export function useRound(userId: number | null): Round | null {
  const json = useSyncExternalStore(subscribeRound, () =>
    JSON.stringify(userId === null ? null : readRound(userId)),
  );
  return useMemo(() => parseRound(JSON.parse(json)), [json]);
}
