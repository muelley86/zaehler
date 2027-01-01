/** QR-Code aus der Adresse (`/erfassen?token=`). */

import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';

import { isValidToken } from '@/features/scanner/parseScannedUrl';
import { ApiError, NetworkError, api } from '@/lib/api';
import type { QrTokenResolveResponse } from '@/lib/types';
import { useLatestRef } from '@/lib/useLatestRef';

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

interface QrToken {
  /** Hinweis zum letzten Code, bis er geschlossen wird. */
  warning: string | null;
  dismiss: () => void;
  /** Freier Code, den dieser Benutzer zuordnen darf. */
  assignToken: string | null;
  closeAssign: () => void;
}

/**
 * Löst `?token=` auf. `onResolved` ersetzt die Adresse durch `?mp=`; sonst fällt
 * nur der Token weg, und was vorher zu sehen war, bleibt.
 */
export function useQrToken(onResolved: (mpId: number) => void): QrToken {
  const [searchParams, setSearchParams] = useSearchParams();
  const [warning, setWarning] = useState<string | null>(null);
  const [assignToken, setAssignToken] = useState<string | null>(null);
  const token = searchParams.get('token')?.trim() ?? null;

  const removeToken = () => {
    const next = new URLSearchParams(searchParams);
    next.delete('token');
    setSearchParams(next, { replace: true });
  };
  const handlers = useLatestRef({ onResolved, removeToken });

  useEffect(() => {
    if (token === null) return;
    let cancelled = false;
    const finish = (text: string | null, free: string | null = null) => {
      setWarning(text);
      setAssignToken(free);
      handlers.current.removeToken();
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
  return { warning, dismiss, assignToken, closeAssign };
}
