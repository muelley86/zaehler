/** QR-Code aus der Adresse (`/erfassen?token=`). */

import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';

import { isValidToken } from '@/features/scanner/parseScannedUrl';
import { ApiError, NetworkError, api } from '@/lib/api';
import type { QrTokenResolveResponse } from '@/lib/types';
import { useLatestRef } from '@/lib/useLatestRef';

import { cameFromList } from './recordAddress';

/** ``?token=`` mit ungültigem Format — läuft wie ein Resolve-Fehler durch die
 * Promise-Kette des Token-Effekts, ohne dass ein Request abgeht. */
class InvalidQrTokenError extends Error {}

/** Löst den Token auf. Das Format wird geprüft, BEVOR er in den API-Pfad kommt —
 * ein manipulierter Query-Param (z. B. `..%2f..`) darf ihn nicht verschieben. */
function resolveToken(token: string): Promise<QrTokenResolveResponse> {
  return isValidToken(token)
    ? api.get<QrTokenResolveResponse>(`/qr-tokens/${encodeURIComponent(token)}/resolve`)
    : Promise.reject(new InvalidQrTokenError());
}

const NOT_ASSIGNED =
  'Dieser QR-Code ist noch keiner Messstelle zugeordnet — bitte den Admin um die Zuordnung bitten.';

function tokenErrorText(err: unknown): string {
  if (err instanceof InvalidQrTokenError) return 'Ungültiger QR-Code.';
  if (err instanceof NetworkError) {
    return 'Ohne Verbindung lässt sich dieser QR-Code nicht zuordnen, er wurde hier noch nie gescannt. Wähle die Messstelle in der Liste.';
  }
  return err instanceof ApiError && err.status === 404
    ? 'Ungültiger QR-Code — keine Zuordnung gefunden.'
    : 'QR-Code konnte nicht aufgelöst werden.';
}

interface QrTokenHandlers {
  onResolved: (mpId: number) => void;
  /** Gescheitert, abgebrochen oder frei. `true`: Die Seite wechselt selbst die Adresse. */
  onDropped: () => boolean;
}

interface QrToken {
  /** Der Code wird noch gelesen. */
  pending: boolean;
  cancel: () => void;
  /** Hinweis zum letzten Code, bis er geschlossen wird. */
  warning: string | null;
  dismiss: () => void;
  /** Freier Code, den dieser Benutzer zuordnen darf. */
  assignToken: string | null;
  closeAssign: () => void;
}

/** Nimmt den Token aus der Adresse; was vorher zu sehen war, kommt wieder. */
function useRemoveToken() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const state: unknown = location.state;
  return () => {
    // Die Liste steht noch im Verlauf davor.
    if (!searchParams.has('mp') && cameFromList(state)) {
      void navigate(-1);
      return;
    }
    const next = new URLSearchParams(searchParams);
    next.delete('token');
    setSearchParams(next, { replace: true, state });
  };
}

/** Löst `?token=` auf. `onResolved` ersetzt die Adresse durch `?mp=`. */
export function useQrToken({ onResolved, onDropped }: QrTokenHandlers): QrToken {
  const [searchParams] = useSearchParams();
  const removeToken = useRemoveToken();
  const [warning, setWarning] = useState<string | null>(null);
  const [assignToken, setAssignToken] = useState<string | null>(null);
  const token = searchParams.get('token')?.trim() ?? null;

  const drop = () => {
    if (!onDropped()) removeToken();
  };
  const handlers = useLatestRef({ onResolved, drop });

  useEffect(() => {
    if (token === null) return;
    let cancelled = false;
    const finish = (text: string | null, free: string | null = null) => {
      setWarning(text);
      setAssignToken(free);
      handlers.current.drop();
    };
    resolveToken(token)
      .then((resolved) => {
        if (cancelled) return;
        if (resolved.measuring_point_id !== null) {
          setWarning(null);
          handlers.current.onResolved(resolved.measuring_point_id);
        } else if (resolved.can_assign) finish(null, token);
        else finish(NOT_ASSIGNED);
      })
      .catch((err: unknown) => {
        if (!cancelled) finish(tokenErrorText(err));
      });
    return () => {
      cancelled = true;
    };
  }, [token, handlers]);

  const dismiss = useCallback(() => setWarning(null), []);
  const closeAssign = useCallback(() => setAssignToken(null), []);
  return { pending: token !== null, cancel: drop, warning, dismiss, assignToken, closeAssign };
}
