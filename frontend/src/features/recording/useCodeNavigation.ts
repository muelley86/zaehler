/** Wechsel der Messstelle durch einen Code, auf „Erfassen“ und in der Spalte der Übersicht. */

import { useState } from 'react';
import type { NavigateOptions } from 'react-router';
import { useLocation, useNavigate } from 'react-router';

import type { ScannedQr } from '@/features/scanner/parseScannedUrl';

interface CodeSource {
  /** Seite, auf der das Formular steht. */
  path: string;
  /** Bleibt beim Scan stehen: Scheitert der Code, geht es dort weiter. */
  params: URLSearchParams;
  /** Wie der Scan in den Verlauf kommt. */
  step: NavigateOptions;
  /** Ein Code führt zu einer Messstelle, gelesen, direkt oder eben zugeordnet. */
  onLanded: (mpId: number) => void;
}

export function useCodeNavigation({ path, params, step, onLanded }: CodeSource) {
  const navigate = useNavigate();
  const location = useLocation();
  const state: unknown = location.state;
  // Die Adresse mit dem Code wird erst später gerendert; bis dahin gilt er schon als anstehend.
  const [leftKey, setLeftKey] = useState<string | null>(null);
  if (leftKey !== null && leftKey !== location.key) setLeftKey(null);
  const land = (mpId: number, options: NavigateOptions) => {
    onLanded(mpId);
    void navigate(`${path}?mp=${mpId}`, options);
  };
  return {
    leaving: leftKey === location.key,
    /** Der Token ist schon ein eigener Schritt im Verlauf oder hat ihn ersetzt. */
    toResolved: (mpId: number) => land(mpId, { replace: true, state }),
    toScanned: (scanned: ScannedQr) => {
      if (scanned.kind === 'mp') {
        land(scanned.mp, step);
        return;
      }
      setLeftKey(location.key);
      const next = new URLSearchParams(params);
      next.set('token', scanned.token);
      void navigate(`${path}?${next.toString()}`, step);
    },
    /** Der freie Code ist jetzt zugeordnet. */
    toAssigned: (mpId: number) => land(mpId, { replace: true, state }),
  };
}
