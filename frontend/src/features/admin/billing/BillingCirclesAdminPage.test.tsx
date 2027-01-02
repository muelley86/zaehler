/**
 * Abrechnungskreise-Seite: Kreise direkt unter der Monatsübersicht, Stammdaten-Import darunter
 * eingeklappt, Neuanlage im Dialog. Nur fiktive Werte.
 */
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { fireEvent, screen, within } from '@testing-library/react';

import { renderWithRouter } from '@/tests/render';
import { server } from '@/tests/server';

import { BillingCirclesAdminPage } from './BillingCirclesAdminPage';

const KREIS = {
  id: 1,
  code: 'NORD',
  name: 'Musterhof',
  abnahmestelle: 'Musterweg 1',
  marktlokation: null,
};

describe('BillingCirclesAdminPage', () => {
  it('zeigt die Kreise unter der Monatsübersicht, den Import eingeklappt', async () => {
    server.use(
      http.get('/api/v1/billing-circles', () => HttpResponse.json([KREIS])),
      http.get('/api/v1/billing-circles/overview', () =>
        HttpResponse.json({ von: '2026-08', bis: '2026-08', monate: ['2026-08'], kreise: [] }),
      ),
      http.get('/api/v1/billing-circles/unassigned-meters', () => HttpResponse.json([])),
    );
    renderWithRouter(<BillingCirclesAdminPage />);
    expect(await screen.findByText('Musterhof')).toBeInTheDocument();

    const importieren = screen.getByRole('button', { name: 'Stammdaten importieren' });
    const koepfe = [
      screen.getByText('Monatsübersicht', { exact: true }),
      screen.getByText('Kreise', { exact: true }),
      importieren,
      screen.getByRole('button', { name: /Nicht abgerechnete Strom-Messstellen/ }),
    ];
    for (let i = 1; i < koepfe.length; i++) {
      // DOCUMENT_POSITION_FOLLOWING: der Kopf steht im Dokument nach seinem Vorgänger.
      expect(
        koepfe[i - 1]!.compareDocumentPosition(koepfe[i]!) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }

    expect(importieren).toHaveAttribute('aria-expanded', 'false');
  });

  it('legt einen Kreis im Dialog an und behält die Eingaben bei einem Fehler', async () => {
    server.use(
      http.get('/api/v1/billing-circles', () => HttpResponse.json([KREIS])),
      http.get('/api/v1/billing-circles/overview', () =>
        HttpResponse.json({ von: '2026-08', bis: '2026-08', monate: ['2026-08'], kreise: [] }),
      ),
      http.get('/api/v1/billing-circles/unassigned-meters', () => HttpResponse.json([])),
      http.post('/api/v1/billing-circles', () =>
        HttpResponse.json(
          { type: 'about:blank', title: 'Conflict', status: 409, detail: 'Code ist vergeben.' },
          { status: 409 },
        ),
      ),
    );
    renderWithRouter(<BillingCirclesAdminPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Kreis anlegen' }));
    const dialog = await screen.findByRole('dialog', { name: 'Kreis anlegen' });
    const name = within(dialog).getByLabelText(/^Name/);
    fireEvent.change(name, { target: { value: 'Neuer Hof' } });
    fireEvent.submit(name.closest('form')!);

    expect(await within(dialog).findByText('Code ist vergeben.')).toBeInTheDocument();
    expect(name).toHaveValue('Neuer Hof');
  });
});
