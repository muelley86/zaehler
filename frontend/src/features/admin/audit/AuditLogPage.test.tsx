import { expect, it } from 'vitest';
import { http, HttpResponse } from 'msw';
import { fireEvent, screen } from '@testing-library/react';

import { renderWithRouter } from '@/tests/render';
import { server } from '@/tests/server';

import { AuditLogPage } from './AuditLogPage';

it('benennt Aktionen und Objekte auf Deutsch', async () => {
  const basis = { user_id: 1, diff: null, ip_address: null, created_at: '2026-01-02T10:00:00Z' };
  server.use(
    http.get('/api/v1/audit-log', () =>
      HttpResponse.json([
        { ...basis, id: 1, action: 'meter_replaced', entity_type: 'measuring_point', entity_id: 7 },
        { ...basis, id: 2, action: 'neu_im_backend', entity_type: 'neues_objekt', entity_id: null },
      ]),
    ),
  );
  renderWithRouter(<AuditLogPage />);
  expect(await screen.findByText('Zähler getauscht')).toBeInTheDocument();
  expect(screen.getByText('Messstelle')).toBeInTheDocument();
  // Unbekannte Werte bleiben sichtbar statt zu verschwinden.
  expect(screen.getByText('neu_im_backend')).toBeInTheDocument();
  expect(screen.getByText('neues_objekt')).toBeInTheDocument();
});

it('lädt ältere Einträge nach, statt die ersten 200 als „gesamt“ auszugeben', async () => {
  const entry = (id: number) => ({
    id,
    user_id: 1,
    action: 'login',
    entity_type: 'user',
    entity_id: id,
    diff: null,
    ip_address: null,
    created_at: '2026-01-02T10:00:00Z',
  });
  server.use(
    http.get('/api/v1/audit-log', ({ request }) => {
      const before = Number(new URL(request.url).searchParams.get('before_id') ?? 251);
      const count = Math.min(200, before - 1);
      return HttpResponse.json(Array.from({ length: count }, (_, i) => entry(before - 1 - i)));
    }),
  );
  renderWithRouter(<AuditLogPage />);
  expect(await screen.findByText('Die letzten 200 Einträge')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Ältere Einträge laden' }));

  expect(await screen.findByText('250 Einträge gesamt')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Ältere Einträge laden' })).not.toBeInTheDocument();
});

it('klappt die Einzelheiten eines Eintrags ein', async () => {
  server.use(
    http.get('/api/v1/audit-log', () =>
      HttpResponse.json([
        {
          id: 1,
          user_id: 1,
          action: 'update',
          entity_type: 'measuring_point',
          entity_id: 7,
          diff: { name: 'Halle' },
          ip_address: null,
          created_at: '2026-01-02T10:00:00Z',
        },
      ]),
    ),
  );
  renderWithRouter(<AuditLogPage />);
  const details = (await screen.findByText('Einzelheiten')).closest('details');
  expect(details).not.toHaveAttribute('open');
  expect(details).toHaveTextContent('"name": "Halle"');
});
