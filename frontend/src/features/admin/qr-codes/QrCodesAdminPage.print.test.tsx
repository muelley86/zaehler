import { http, HttpResponse } from 'msw';
import { expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';

import { renderWithRouter } from '@/tests/render';
import { server } from '@/tests/server';

const { openWindow } = vi.hoisted(() => ({ openWindow: vi.fn(() => true) }));

vi.mock('./QrTokensPrintSheet', async () => ({
  ...(await vi.importActual('./QrTokensPrintSheet')),
  openTokensPrintWindow: openWindow,
}));

import { QrCodesAdminPage } from './QrCodesAdminPage';

it('druckt die ganze Auswahl, auch wenn ein Filter sie ausblendet', async () => {
  const token = (id: number, mp: number | null) => ({
    id,
    token: `token-${id}`,
    measuring_point_id: mp,
    measuring_point_name: mp === null ? null : 'Halle',
    created_at: '2026-01-01T00:00:00Z',
    created_by_user_id: 1,
    assigned_at: null,
    assigned_by_user_id: null,
  });
  server.use(
    http.get('/api/v1/qr-tokens', () => HttpResponse.json([token(1, null), token(2, 7)])),
    http.get('/api/v1/measuring-points', () => HttpResponse.json([])),
  );
  renderWithRouter(<QrCodesAdminPage />);
  fireEvent.click(await screen.findByLabelText('Token token-1 zur Auswahl hinzufügen'));
  fireEvent.click(screen.getByRole('button', { name: /Zugeordnet ·/ }));

  fireEvent.click(screen.getByRole('button', { name: 'Auswahl drucken (1)' }));

  expect(openWindow).toHaveBeenCalledWith(
    [expect.objectContaining({ token: 'token-1' })],
    expect.anything(),
  );
});
