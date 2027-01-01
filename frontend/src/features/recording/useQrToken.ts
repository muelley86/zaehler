/** QR-Code aus der Adresse (`/erfassen?token=`). */

import { useEffect } from 'react';
import { useSearchParams } from 'react-router';

import { isValidToken } from '@/features/scanner/parseScannedUrl';
import { ApiError, api } from '@/lib/api';
import type { QrTokenResolveResponse } from '@/lib/types';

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

function tokenErrorText(err: unknown): string {
  if (err instanceof InvalidQrTokenError) return 'Ungültiger QR-Code.';
  return err instanceof ApiError && err.status === 404
    ? 'Ungültiger QR-Code — keine Zuordnung gefunden.'
    : 'QR-Code konnte nicht aufgelöst werden.';
}

interface TokenHandlers {
  onResolved: (mpId: number) => void;
  onAssign: (token: string) => void;
  onWarning: (text: string) => void;
}

/** `?token=` auflösen und danach aus der Adresse nehmen. Handler müssen stabil sein. */
export function useQrToken({ onResolved, onAssign, onWarning }: TokenHandlers): void {
  const [searchParams, setSearchParams] = useSearchParams();
  useEffect(() => {
    const tokenParam = searchParams.get('token');
    if (tokenParam === null) return;
    const next = new URLSearchParams(searchParams);
    next.delete('token');
    const token = tokenParam.trim();
    resolveToken(token)
      .then((resolved) => {
        if (resolved.measuring_point_id !== null) onResolved(resolved.measuring_point_id);
        else if (resolved.can_assign) onAssign(token);
        else {
          onWarning(
            'Dieser QR-Code ist noch keiner Messstelle zugeordnet — bitte den Admin um die Zuordnung bitten.',
          );
        }
      })
      .catch((err: unknown) => onWarning(tokenErrorText(err)))
      .finally(() => setSearchParams(next, { replace: true }));
  }, [searchParams, setSearchParams, onResolved, onAssign, onWarning]);
}
