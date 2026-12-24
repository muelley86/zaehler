/** Abmelden samt Rückfragen und Fehlermeldung — geteilt von Sidebar und „Mehr". */

import { useNavigate } from 'react-router';

import { useOnlineStatus } from '@/features/offline/offline-context';
import { countOpen } from '@/lib/offline/outbox';
import { useAuth } from './auth-context';

export function useLogoutFlow(): () => Promise<void> {
  const { me, logout } = useAuth();
  const { isOnline } = useOnlineStatus();
  const navigate = useNavigate();

  return async () => {
    if (!isOnline) {
      // Offline kann die Server-Session nicht invalidiert werden — und ein
      // rein lokaler Logout würde den Offline-Zugriff sinnlos zerstören.
      window.alert('Abmelden ist offline nicht möglich.');
      return;
    }
    // Nicht synchronisierte Erfassungen würden beim Logout-Purge verworfen.
    const open = me ? await countOpen(me.id).catch(() => 0) : 0;
    if (
      open > 0 &&
      !window.confirm(
        `${open === 1 ? 'Eine nicht synchronisierte Erfassung' : `${open} nicht synchronisierte Erfassungen`} — trotzdem abmelden und verwerfen?`,
      )
    ) {
      return;
    }
    try {
      await logout();
    } catch {
      // Server nicht erreichbar, obwohl der Browser "online" meldet (z. B.
      // Heimnetz-Server unterwegs): Session ist nicht widerrufen.
      window.alert(
        'Abmelden fehlgeschlagen — Server nicht erreichbar. Bitte später erneut versuchen.',
      );
      return;
    }
    void navigate('/login', { replace: true });
  };
}
