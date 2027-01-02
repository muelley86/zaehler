/** Abmelden samt Rückfragen und Fehlermeldung — geteilt von Sidebar und „Mehr". */

import { useNavigate } from 'react-router';

import { askConfirm, showMessage } from '@/components/ui';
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
      await showMessage({
        title: 'Offline nicht möglich',
        text: 'Abmelden braucht eine Verbindung zum Server.',
      });
      return;
    }
    // Nicht synchronisierte Erfassungen würden beim Logout-Purge verworfen.
    const open = me ? await countOpen(me.id).catch(() => 0) : 0;
    if (open > 0) {
      const confirmed = await askConfirm({
        title: 'Abmelden und verwerfen?',
        text:
          open === 1
            ? 'Eine Erfassung ist noch nicht übertragen. Beim Abmelden geht sie verloren.'
            : `${open} Erfassungen sind noch nicht übertragen. Beim Abmelden gehen sie verloren.`,
        confirmLabel: 'Abmelden und verwerfen',
        destructive: true,
      });
      if (!confirmed) return;
    }
    try {
      await logout();
    } catch {
      // Server nicht erreichbar, obwohl der Browser "online" meldet (z. B.
      // Heimnetz-Server unterwegs): Session ist nicht widerrufen.
      await showMessage({
        title: 'Abmelden fehlgeschlagen',
        text: 'Der Server ist nicht erreichbar. Bitte später erneut versuchen.',
      });
      return;
    }
    void navigate('/login', { replace: true });
  };
}
