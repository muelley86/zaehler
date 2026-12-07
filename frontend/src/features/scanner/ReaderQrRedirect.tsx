/**
 * QR-Kurzlink fuer die Rolle `reader`: ein Leser erfasst nichts, soll nach dem
 * Scan eines Etiketts aber bei den Staenden dieser Messstelle landen.
 *
 * Loest den Token auf und leitet auf `/erfassungen?mp={id}` weiter. Ist der
 * Token unbekannt, keiner Messstelle zugeordnet oder schlaegt die Abfrage fehl,
 * geht es auf die Startseite — dort gibt es fuer den Leser nichts zu tun, was
 * eine Fehlermeldung rechtfertigen wuerde.
 */

import { useEffect, useState } from 'react';
import type { JSX } from 'react';
import { Navigate } from 'react-router';

import { api } from '@/lib/api';
import type { QrTokenResolveResponse } from '@/lib/types';

const FALLBACK_PATH = '/';

export function ReaderQrRedirect({ token }: { token: string }): JSX.Element | null {
  const [target, setTarget] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .get<QrTokenResolveResponse>(`/qr-tokens/${encodeURIComponent(token)}/resolve`)
      .then((resolved) => {
        if (cancelled) return;
        setTarget(
          resolved.measuring_point_id === null
            ? FALLBACK_PATH
            : `/erfassungen?mp=${resolved.measuring_point_id}`,
        );
      })
      .catch(() => {
        // Unbekannter Token (404), keine Verbindung, abgelaufene Sitzung: kein
        // eigener Fehlerbildschirm, der Leser landet auf der Startseite. Eine
        // verlorene Sitzung meldet `lib/api.ts` selbst an den AuthProvider.
        if (!cancelled) setTarget(FALLBACK_PATH);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  if (target === null) return null;
  return <Navigate to={target} replace />;
}
