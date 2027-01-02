/** Gemeinsames für die Tests der Auswertungen: Seite je Rolle und AbortSignal. */

import { vi } from 'vitest';

import { GlobalDateRange } from '@/components/GlobalDateRange';
import { AuthContext, type AuthState } from '@/features/auth/auth-context';
import { api } from '@/lib/api';
import type { UserRole } from '@/lib/types';
import { renderWithRouter } from '@/tests/render';

import { AnalysisPage } from './AnalysisPage';

export function renderAnalysis(path = '/auswertungen', role: UserRole = 'admin') {
  // Teil-Mock: gelesen werden nur `me.id` und `me.role`.
  const auth = { me: { id: 1, username: 'test', role } } as unknown as AuthState;
  return renderWithRouter(
    <AuthContext.Provider value={auth}>
      {/* Steht sonst im App-Rahmen. */}
      <GlobalDateRange variant="mobile" />
      <AnalysisPage />
    </AuthContext.Provider>,
    { initialEntries: [path] },
  );
}

/** `fetch` (undici) nimmt das AbortSignal von jsdom nicht an; ohne es lädt MSW normal. */
export function stripAbortSignal(): void {
  const real = api.getWithMeta;
  vi.spyOn(api, 'getWithMeta').mockImplementation(<T,>(path: string) => real<T>(path));
}
