/**
 * Globale Suche: Treffer ab Mindestlänge, Verwerfen alter Treffer beim
 * Kürzen der Eingabe und leeres Feld nach Schließen + erneutem Öffnen.
 */

import { useLocation } from 'react-router';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { renderWithRouter } from '@/tests/render';
import { server } from '@/tests/server';
import type { SearchHit } from '@/lib/types';

import { GlobalSearchSheet } from './GlobalSearchSheet';

const { authState } = vi.hoisted(() => ({
  authState: { role: 'admin' },
}));

vi.mock('@/features/auth/auth-context', () => ({
  useAuth: () => ({
    me: { id: 1, username: 'u', role: authState.role, is_active: true },
    loading: false,
    login: vi.fn(),
    logout: vi.fn(),
    refresh: vi.fn(),
  }),
}));

const HIT: SearchHit = {
  measuring_point_id: 7,
  measuring_point_name: 'Strom Halle',
  location_id: null,
  location_name: null,
  main_location_id: null,
  main_location_name: 'Hof',
  matched_via: 'serial',
  matched_detail: 'Z-4711',
};

function mockSearch() {
  server.use(http.get('/api/v1/search', () => HttpResponse.json([HIT])));
}

function PathProbe() {
  const { pathname, search } = useLocation();
  return <div data-testid="ziel">{pathname + search}</div>;
}

describe('GlobalSearchSheet', () => {
  afterEach(() => {
    authState.role = 'admin';
  });

  it('zeigt Treffer ab der Mindestlänge und verwirft sie beim Kürzen', async () => {
    mockSearch();
    const user = userEvent.setup();
    renderWithRouter(<GlobalSearchSheet open onClose={() => {}} />);

    const input = screen.getByLabelText('Suchbegriff');
    // Erst tippen, wenn der verzögerte Autofokus (50 ms) gesetzt ist — sonst
    // setzt er unter Last mitten im Tippen die Auswahl zurück.
    await waitFor(() => expect(input).toHaveFocus());
    await user.type(input, 'Z-47');
    expect(await screen.findByText('Strom Halle', {}, { timeout: 3000 })).toBeInTheDocument();

    await user.clear(input);
    await user.type(input, 'Z');
    expect(screen.queryByText('Strom Halle')).not.toBeInTheDocument();
    expect(screen.getByText(/Mindestens 2 Zeichen/)).toBeInTheDocument();
  });

  it('startet nach Schließen und erneutem Öffnen mit leerem Feld', async () => {
    mockSearch();
    const user = userEvent.setup();
    const { rerender } = renderWithRouter(<GlobalSearchSheet open onClose={() => {}} />);

    const input = screen.getByLabelText('Suchbegriff');
    await waitFor(() => expect(input).toHaveFocus());
    await user.type(input, 'Z-47');
    expect(await screen.findByText('Strom Halle', {}, { timeout: 3000 })).toBeInTheDocument();

    rerender(<GlobalSearchSheet open={false} onClose={() => {}} />);
    rerender(<GlobalSearchSheet open onClose={() => {}} />);

    expect(screen.getByLabelText('Suchbegriff')).toHaveValue('');
    expect(screen.queryByText('Strom Halle')).not.toBeInTheDocument();
  });

  it('fuehrt einen Leser vom Treffer in die Erfassungsliste statt in die Erfassungsmaske', async () => {
    authState.role = 'reader';
    mockSearch();
    const user = userEvent.setup();
    renderWithRouter(
      <>
        <GlobalSearchSheet open onClose={() => {}} />
        <PathProbe />
      </>,
    );
    const input = screen.getByLabelText('Suchbegriff');
    await waitFor(() => expect(input).toHaveFocus());
    await user.type(input, 'Z-47');
    await user.click(await screen.findByText('Strom Halle', {}, { timeout: 3000 }));

    expect(screen.getByTestId('ziel')).toHaveTextContent('/erfassungen?mp=7');
  });
});
