/** Schnelle Handlungen in der Benutzerliste: aktiv schalten und Passwort zurücksetzen. */

import { useState } from 'react';

import { askText, showMessage } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import type { UserRead } from '@/lib/types';

/** Mindestlänge des Servers (`PasswordResetRequest`). */
export const MIN_PASSWORD_LENGTH = 12;

export function useUserActions(user: UserRead, onChanged: () => void) {
  const [busy, setBusy] = useState(false);

  async function toggleActive() {
    setBusy(true);
    try {
      await api.patch(`/users/${user.id}`, { is_active: !user.is_active });
      onChanged();
    } catch (err) {
      const verb = user.is_active ? 'deaktiviert' : 'aktiviert';
      await showMessage({
        title: `${user.username} wurde nicht ${verb}`,
        text: errorMessage(err, 'Speichern fehlgeschlagen.'),
      });
    } finally {
      setBusy(false);
    }
  }

  async function resetPassword() {
    const password = await askText({
      title: `Passwort von ${user.username} zurücksetzen`,
      label: 'Neues Passwort',
      hint: `Mindestens ${MIN_PASSWORD_LENGTH} Zeichen. ${user.username} wird überall abgemeldet und legt beim nächsten Anmelden ein eigenes fest.`,
      confirmLabel: 'Zurücksetzen',
      verbatim: true,
      minLength: MIN_PASSWORD_LENGTH,
      run: async (value) => {
        await api.post(`/users/${user.id}/reset-password`, { new_password: value });
      },
      errorText: 'Das Passwort konnte nicht zurückgesetzt werden.',
    });
    if (password !== null) onChanged();
  }

  return { busy, toggleActive, resetPassword };
}
