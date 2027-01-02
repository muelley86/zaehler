/** QR-Code aus der Adresse (`/erfassen?token=`). */

import { useCallback, useEffect, useRef, useState } from 'react';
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

interface TokenResult {
  mpId: number | null;
  text: string | null;
  /** Der Code selbst, wenn dieser Benutzer ihn zuordnen darf. */
  free: string | null;
}

async function readToken(token: string): Promise<TokenResult> {
  try {
    const { measuring_point_id: mpId, can_assign: canAssign } = await resolveToken(token);
    if (mpId !== null) return { mpId, text: null, free: null };
    return { mpId, text: canAssign ? null : NOT_ASSIGNED, free: canAssign ? token : null };
  } catch (err) {
    return { mpId: null, text: tokenErrorText(err), free: null };
  }
}

interface QrTokenHandlers {
  onResolved: (mpId: number) => void;
  /** Gescheitert oder frei; der Token fällt danach aus der Adresse. */
  onFailed: () => void;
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
export function useQrToken({ onResolved, onFailed }: QrTokenHandlers): QrToken {
  const [searchParams] = useSearchParams();
  const removeToken = useRemoveToken();
  const [warning, setWarning] = useState<string | null>(null);
  const [assignToken, setAssignToken] = useState<string | null>(null);
  const token = searchParams.get('token')?.trim() ?? null;

  const { key } = useLocation();
  // Ein Code endet genau einmal, auch solange seine Adresse noch gerendert ist.
  const ended = useRef(false);

  const cancel = () => {
    if (ended.current) return;
    ended.current = true;
    removeToken();
  };
  const handlers = useLatestRef({ onResolved, onFailed, removeToken });

  useEffect(() => {
    if (token === null) return;
    let left = false;
    ended.current = false;
    void readToken(token).then(({ mpId, text, free }) => {
      // Abgebrochen, oder die Adresse ist schon eine andere.
      if (left || ended.current) return;
      ended.current = true;
      setWarning(text);
      if (mpId !== null) {
        handlers.current.onResolved(mpId);
        return;
      }
      setAssignToken(free);
      handlers.current.onFailed();
      handlers.current.removeToken();
    });
    return () => {
      left = true;
    };
  }, [token, key, handlers]);

  const dismiss = useCallback(() => setWarning(null), []);
  const closeAssign = useCallback(() => setAssignToken(null), []);
  return { pending: token !== null, cancel, warning, dismiss, assignToken, closeAssign };
}
