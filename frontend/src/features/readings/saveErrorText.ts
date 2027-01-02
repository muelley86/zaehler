import { errorMessage } from '@/lib/api';

/** Eingabefehler (`RangeError` aus `parseDe`) nennen ihren Grund selbst. */
export function saveErrorText(err: unknown): string {
  return err instanceof RangeError ? err.message : errorMessage(err, 'Speichern fehlgeschlagen.');
}
