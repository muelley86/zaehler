import { expect, it } from 'vitest';
import { http, HttpResponse } from 'msw';
import { screen } from '@testing-library/react';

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
