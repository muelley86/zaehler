/**
 * "Stand von <Datum>"-Chip für Seiten, die gecachte Daten zeigen.
 *
 * Rendert offline und bei Daten aus dem Cache (`fromCache`) — diese bleiben alt,
 * auch wenn der Server inzwischen wieder antwortet. Sonst sind die Daten frisch,
 * und der Zeitstempel aus dem `Date`-Header wäre wegen möglichem Clock-Skew nur
 * verwirrend.
 * `servedAt` kommt aus `api.getWithMeta` (bei Cache-Antworten der Zeitpunkt
 * der ursprünglichen Server-Antwort).
 */

import { History } from 'lucide-react';

import { useOnlineStatus } from '@/features/offline/offline-context';
import { formatDateTimeDe } from '@/lib/format';

interface StaleDataHintProps {
  servedAt: Date | null;
  fromCache?: boolean;
}

export function StaleDataHint({ servedAt, fromCache = false }: StaleDataHintProps) {
  const { isOnline } = useOnlineStatus();
  if (!servedAt || (isOnline && !fromCache)) return null;
  return (
    <span
      data-testid="stale-data-hint"
      className="inline-flex items-center gap-1.5 rounded-pill border-hairline border-warning/40 bg-warning/10 px-2.5 py-1 text-caption text-secondary"
    >
      <History size={12} aria-hidden />
      Stand von {formatDateTimeDe(servedAt.toISOString())}
    </span>
  );
}
