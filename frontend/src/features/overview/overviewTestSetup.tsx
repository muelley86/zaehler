/** Seite „Übersicht“ mit Rolle, Adresse und gewählten Filtern. */

import { fireEvent, screen, within } from '@testing-library/react';
import { useLocation } from 'react-router';

import { GlobalDateRange } from '@/components/GlobalDateRange';
import { AuthContext, type AuthState } from '@/features/auth/auth-context';
import type { UserRole } from '@/lib/types';
import { renderWithRouter } from '@/tests/render';

import { OverviewPage } from './OverviewPage';
import { useDueCount } from './useOverview';

export function renderOverview(role: UserRole = 'admin') {
  function Probe() {
    const { pathname, search } = useLocation();
    return (
      <>
        <output data-testid="adresse">{pathname + search}</output>
        {/* Wie die Zahl in der Leiste links. */}
        <output data-testid="leiste">{useDueCount(true)}</output>
      </>
    );
  }
  // Teil-Mock: gelesen werden nur `me.id` und `me.role`.
  const auth = { me: { id: 1, username: 'test', role } } as unknown as AuthState;
  return renderWithRouter(
    <AuthContext.Provider value={auth}>
      {/* Steht sonst im App-Rahmen. */}
      <GlobalDateRange variant="rail" />
      <OverviewPage />
      <Probe />
    </AuthContext.Provider>,
  );
}

export const address = () => screen.getByTestId('adresse').textContent;
export const railCount = () => screen.getByTestId('leiste').textContent;

/** Öffnet die Filter am Handy und liefert den Dialog. */
export async function openFilterSheet(): Promise<HTMLElement> {
  fireEvent.click(await screen.findByRole('button', { name: /^Filter( \(\d+ aktiv\))?$/ }));
  return screen.getByRole('dialog');
}

/** Wählt am Handy einen Wert und schließt den Dialog. */
export async function pickFilter(dropdown: string, option: string): Promise<void> {
  const dialog = await openFilterSheet();
  fireEvent.click(within(dialog).getByRole('button', { name: dropdown }));
  fireEvent.click(await screen.findByRole('checkbox', { name: option }));
  fireEvent.click(within(dialog).getByRole('button', { name: 'Fertig' }));
}
