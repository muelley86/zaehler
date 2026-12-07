import type { Me } from './types';

/** Darf der Nutzer Daten erfassen oder ändern? Admin und Erfasser ja, Leser nie. */
export function canRecord(me: Me | null): boolean {
  return me?.role === 'admin' || me?.role === 'recorder';
}
