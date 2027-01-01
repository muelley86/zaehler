/**
 * Daten zum Erfassen: alle Messstellen und die Stände der gewählten, offline aus
 * dem Stammdaten-Abbild. Noch nicht übertragene Werte liegen über den Ständen.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';

import { useAuth } from '@/features/auth/auth-context';
import { NetworkError, api, errorMessage } from '@/lib/api';
import { loadMasterDataSnapshot } from '@/lib/offline/masterData';
import { latestPendingByRegister, subscribeOutbox } from '@/lib/offline/outbox';
import type { PendingRegisterValue } from '@/lib/offline/outbox';
import { SYNCED_EVENT } from '@/lib/offline/syncEngine';
import type { MeasuringPointRead, RegisterStateRead } from '@/lib/types';

type States = ReadonlyMap<number, RegisterStateRead>;
type Pending = ReadonlyMap<number, PendingRegisterValue>;

export interface RecordData {
  points: MeasuringPointRead[] | null;
  error: string | null;
  /** Zeitpunkt der (ggf. zwischengespeicherten) Messstellen-Antwort. */
  servedAt: Date | null;
  fromCache: boolean;
  states: States;
  /** Register, deren Stand aus der Warteschlange stammt. */
  pendingRegisterIds: ReadonlySet<number>;
  reloadStates: () => void;
}

type PointsData = Pick<RecordData, 'points' | 'error' | 'servedAt' | 'fromCache'>;

/** Stände wurden gelöscht („Rückgängig“); die sichtbaren neu laden. */
export const READINGS_CHANGED_EVENT = 'meters:readings-changed';

const LOADING: PointsData = { points: null, error: null, servedAt: null, fromCache: false };
const OFFLINE_WITHOUT_DATA =
  'Offline — noch keine gespeicherten Daten. Bitte die Seite einmal öffnen, während der Server erreichbar ist.';

async function fetchPoints(userId: number | null): Promise<PointsData> {
  try {
    const { data, servedAt, fromCache } =
      await api.getWithMeta<MeasuringPointRead[]>('/measuring-points');
    return { points: data, error: null, servedAt, fromCache };
  } catch (err) {
    if (!(err instanceof NetworkError)) {
      return { ...LOADING, error: errorMessage(err, 'Konnte Messstellen nicht laden.') };
    }
    // Auch der Service Worker hatte nichts: Das Abbild sichert die Erfassung.
    const snapshot = userId === null ? null : await loadMasterDataSnapshot(userId);
    if (!snapshot) return { ...LOADING, error: OFFLINE_WITHOUT_DATA };
    return {
      points: snapshot.points,
      error: null,
      servedAt: new Date(snapshot.fetchedAt),
      fromCache: true,
    };
  }
}

const byRegister = (list: RegisterStateRead[]): States =>
  new Map(list.map((state) => [state.register_id, state]));

/** Ergänzt `known`. Scheitert der Abruf, bleiben bekannte Stände unangetastet. */
async function fetchStates(
  mpId: number,
  userId: number | null,
): Promise<(known: States) => States> {
  try {
    const list = await api.get<RegisterStateRead[]>(`/measuring-points/${mpId}/state`);
    return (known) => new Map([...known, ...byRegister(list)]);
  } catch (err) {
    const offline = err instanceof NetworkError && userId !== null;
    const snapshot = offline ? await loadMasterDataSnapshot(userId) : null;
    const list = snapshot?.statesByMpId[mpId] ?? [];
    return (known) => new Map([...byRegister(list), ...known]);
  }
}

/** Ein offener Offline-Wert mit neuerem Zeitpunkt überlagert den Stand seines Registers. */
function overlayPending(
  states: States,
  pending: Pending,
): Pick<RecordData, 'states' | 'pendingRegisterIds'> {
  const merged = new Map(states);
  const pendingRegisterIds = new Set<number>();
  for (const [registerId, { value, readingAt }] of pending) {
    const state = states.get(registerId);
    // Ohne Server-Stand fehlen die Pflichtfelder des Registers.
    if (!state) continue;
    const pendingAt = Date.parse(readingAt);
    if (!Number.isFinite(pendingAt)) continue;
    if (state.last_reading_at !== null && pendingAt <= Date.parse(state.last_reading_at)) continue;
    merged.set(registerId, {
      ...state,
      current_value: value,
      last_reading_value: value,
      last_reading_at: readingAt,
    });
    pendingRegisterIds.add(registerId);
  }
  return { states: merged, pendingRegisterIds };
}

function usePending(userId: number | null): Pending {
  const [pending, setPending] = useState<Pending>(() => new Map());
  useEffect(() => {
    if (userId === null) return;
    let cancelled = false;
    const update = () => {
      void latestPendingByRegister(userId)
        .then((map) => {
          if (!cancelled) setPending(map);
        })
        .catch(() => {
          /* IndexedDB nicht verfügbar — dann kein Overlay. */
        });
    };
    update();
    const unsubscribe = subscribeOutbox(update);
    return () => {
      cancelled = true;
      unsubscribe();
      // Fremde Offline-Werte beim Benutzerwechsel verwerfen.
      setPending(new Map());
    };
  }, [userId]);
  return pending;
}

function usePoints(userId: number | null): PointsData {
  const [data, setData] = useState(LOADING);
  useEffect(() => {
    let cancelled = false;
    void fetchPoints(userId).then((next) => {
      if (!cancelled) setData(next);
    });
    return () => {
      cancelled = true;
    };
  }, [userId]);
  return data;
}

/** Lädt Messstellen und nur die Stände der gewählten; mischt Offline-Werte ein. */
export function useRecordData(mpId: number | null): RecordData {
  const userId = useAuth().me?.id ?? null;
  const pointsData = usePoints(userId);
  const pending = usePending(userId);
  const [known, setKnown] = useState<States>(() => new Map());
  const [reloads, setReloads] = useState(0);
  const reloadStates = useCallback(() => setReloads((count) => count + 1), []);

  // Eine gemerkte, aber entzogene oder gelöschte Messstelle gar nicht erst anfragen.
  const selectedId = pointsData.points?.some((mp) => mp.id === mpId) ? mpId : null;

  useEffect(() => {
    if (selectedId === null) return;
    let cancelled = false;
    void fetchStates(selectedId, userId).then((merge) => {
      if (!cancelled) setKnown(merge);
    });
    return () => {
      cancelled = true;
    };
  }, [selectedId, userId, reloads]);

  useEffect(() => {
    const events = [SYNCED_EVENT, READINGS_CHANGED_EVENT];
    for (const name of events) window.addEventListener(name, reloadStates);
    return () => {
      for (const name of events) window.removeEventListener(name, reloadStates);
    };
  }, [reloadStates]);

  const merged = useMemo(() => overlayPending(known, pending), [known, pending]);
  return { ...pointsData, ...merged, reloadStates };
}
