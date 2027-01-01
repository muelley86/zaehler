import { useLocation, useNavigate } from 'react-router';

import { useAuth } from '@/features/auth/auth-context';

import { parentPath } from './navItems';

/** Stelle im Verlauf, die react-router mitführt; 0 = die App wurde hier geöffnet. */
function historyIndex(): number {
  const state: unknown = window.history.state;
  if (typeof state !== 'object' || state === null || !('idx' in state)) return 0;
  return typeof state.idx === 'number' ? state.idx : 0;
}

/**
 * „Zurück“ der Kopfzeile: ein Schritt im Verlauf, wenn er in der App liegt.
 * Direkt geöffnete Unterseiten (Lesezeichen, QR-Code) führen zur
 * übergeordneten Seite statt aus der App.
 */
export function useGoBack(): { canGoBack: boolean; goBack: () => void } {
  const { me } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const parent = parentPath(pathname, me);

  return {
    canGoBack: parent !== null,
    goBack: () => {
      if (parent === null) return;
      if (historyIndex() > 0) void navigate(-1);
      else void navigate(parent, { replace: true });
    },
  };
}
