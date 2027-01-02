/** `/admin`: Gruppen mit Anzahl; ein ausgefallener Endpunkt nimmt nur seine Anzahl mit. */

import { screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';

import { renderWithRouter } from '@/tests/render';
import { server } from '@/tests/server';

import { AdminHubPage } from './AdminHubPage';

vi.mock('@/features/auth/auth-context', () => ({
  useAuth: () => ({ me: { id: 1, username: 'admin', role: 'admin', can_billing: false } }),
}));

const LISTS = ['users', 'measuring-points', 'locations', 'main-locations', 'suppliers', 'mieters'];

describe('AdminHubPage', () => {
  it('zeigt Gruppen, volle Namen und die Anzahl', async () => {
    server.use(
      ...LISTS.map((list) => http.get(`/api/v1/${list}`, () => HttpResponse.json([{}, {}, {}]))),
      http.get('/api/v1/qr-tokens', () => HttpResponse.json([])),
      http.get('/api/v1/owners', () => HttpResponse.error()),
    );
    renderWithRouter(<AdminHubPage />);
    expect(screen.getByRole('heading', { name: 'Personen und Verträge' })).toBeInTheDocument();
    const points = screen.getByRole('link', { name: /^Messstellen/ });
    expect(points).toHaveAttribute('href', '/admin/messstellen');
    expect(await within(points).findByText('3')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Eigentümer/ })).not.toHaveTextContent(/\d/);
  });
});
