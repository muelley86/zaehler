import type { UserRole } from './types';

/** Anzeigename einer Benutzerrolle. */
export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Admin',
  recorder: 'Erfasser',
  reader: 'Leser',
};
