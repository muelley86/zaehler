/**
 * Abrechnungskreis-Detail: Reihenfolge der Abschnitte, Einklappen (Prüfabschnitte nach Befund,
 * Empfängergruppen immer), Positionen, Prüfbericht mit Befunden, Anlegen einer Restposition und
 * einer Messstellen-Position über die Suchauswahl.
 */
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { answerDialog } from '@/tests/dialogs';
import { renderWithRouter } from '@/tests/render';
import { server } from '@/tests/server';

import { BillingCircleDetailPage } from './BillingCircleDetailPage';

const navigate = vi.hoisted(() => vi.fn());

vi.mock('react-router', async () => {
  const actual = await vi.importActual<typeof import('react-router')>('react-router');
  const params = { id: '1' };
  return { ...actual, useParams: () => params, useNavigate: () => navigate };
});

function mockApi() {
  server.use(
    http.get('/api/v1/billing-circles/1', () =>
      HttpResponse.json({
        id: 1,
        code: 'SUED',
        name: 'Musterhof Nord',
        rechnungsleger: 'Musterhof Holding GmbH',
        abnahmestelle: 'AID-000002',
        marktlokation: null,
        note: null,
      }),
    ),
    http.get('/api/v1/billing-circles/1/positions', () =>
      HttpResponse.json([
        {
          id: 10,
          circle_id: 1,
          sort_order: 0,
          label: 'Pumpe',
          kind: 'meter',
          measuring_point_id: 5,
          measuring_point_name: 'SUED - Pumpe',
          parent_position_id: null,
          owner_id: null,
          owner_name: null,
          recipient_name: 'Nord KG',
          recipient_internal: false,
          kostenstelle: null,
          invoice_line: null,
          note: null,
          valid_from: '2026-08-01',
          valid_to: null,
        },
      ]),
    ),
    http.get('/api/v1/billing-circles/1/invoices', () => HttpResponse.json([])),
    http.get('/api/v1/billing-circles/1/runs', () => HttpResponse.json([])),
    http.get('/api/v1/billing-circles/1/verlauf', () =>
      HttpResponse.json({ monate: [], empfaenger: [], positionen: [] }),
    ),
    http.get('/api/v1/billing-circles/1/readings', () =>
      HttpResponse.json({
        monat: '2026-08',
        stichtag_alt: '2026-07-31',
        stichtag_neu: '2026-08-31',
        max_abstand_tage: 3,
        positions: [],
        findings: [],
      }),
    ),
    http.get('/api/v1/billing-circles/1/check', () =>
      HttpResponse.json({
        stichtag: '2026-08-31',
        positions: [
          {
            position_id: 10,
            label: 'Pumpe',
            kind: 'meter',
            measuring_point_id: 5,
            measuring_point_name: 'SUED - Pumpe',
            parent_position_id: null,
            owner_id: null,
            owner_name: null,
            internal_allocation: false,
            kostenstelle: 10108,
            mieter_name: null,
            invoice_line: 'Strom (gewerblich) Kostenstelle 10108',
          },
        ],
        findings: [
          {
            position_id: 10,
            label: 'Pumpe',
            code: 'ohne_eigentuemer',
            message: 'Kein Eigentuemer (Empfaenger) zum Stichtag.',
          },
        ],
      }),
    ),
    http.get('/api/v1/measuring-points', () => HttpResponse.json([])),
    http.get('/api/v1/billing-circles/recipients', () =>
      HttpResponse.json([{ id: 3, name: 'Nord KG' }]),
    ),
  );
}

describe('BillingCircleDetailPage', () => {
  it('lässt nach dem Löschen kein Zurück auf den gelöschten Kreis', async () => {
    mockApi();
    server.use(
      http.delete('/api/v1/billing-circles/1', () => new HttpResponse(null, { status: 204 })),
    );
    renderWithRouter(<BillingCircleDetailPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Bearbeiten' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Abrechnungskreis löschen' }));
    expect(await screen.findByText(/keine Positionen, Rechnungen/)).toBeInTheDocument();
    await answerDialog(/Abrechnungskreis .* löschen\?/, 'Löschen');
    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith('/admin/abrechnungskreise', { replace: true }),
    );
  });

  it('ordnet Läufe, Rechnungen, Verlauf, Zählerstände, Prüfbericht und Positionen', async () => {
    mockApi();
    const { container } = renderWithRouter(<BillingCircleDetailPage />);
    await screen.findByRole('button', { name: /Prüfbericht/ });
    const text = container.textContent ?? '';
    const order = [
      'Abrechnungsläufe',
      'Rechnungen',
      'Verlauf',
      'Zählerstände zum Monatsende',
      'Prüfbericht',
      'Position hinzufügen',
    ].map((t) => text.indexOf(t));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it('klappt Zählerstände ohne Befund zu und den Prüfbericht mit Befund auf', async () => {
    mockApi();
    renderWithRouter(<BillingCircleDetailPage />);
    const zaehler = await screen.findByRole('button', { name: /Zählerstände zum Monatsende/ });
    await waitFor(() => expect(zaehler).toHaveTextContent('in Ordnung'));
    expect(zaehler).toHaveAttribute('aria-expanded', 'false');
    // Auch die Abrechnungsläufe haben ein Monatsfeld — nur im eigenen Abschnitt suchen.
    const abschnitt = within(zaehler.closest('section') ?? document.body);
    expect(abschnitt.queryByLabelText(/Abrechnungsmonat/)).not.toBeInTheDocument();
    const pruef = screen.getByRole('button', { name: /Prüfbericht/ });
    await waitFor(() => expect(pruef).toHaveTextContent('1 Befund'));
    expect(pruef).toHaveAttribute('aria-expanded', 'true');

    fireEvent.click(zaehler);
    expect(zaehler).toHaveAttribute('aria-expanded', 'true');
    expect(abschnitt.getByLabelText(/Abrechnungsmonat/)).toBeInTheDocument();
    fireEvent.click(pruef);
    expect(screen.queryByText(/Kein Eigentuemer/)).not.toBeInTheDocument();
  });

  it('zeigt Positionen, aufgelöste Rechnungszeile und Befunde', async () => {
    mockApi();
    renderWithRouter(<BillingCircleDetailPage />);
    expect(await screen.findByText('SUED – Musterhof Nord')).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'Nord KG' }));
    expect(await screen.findByText(/Messstelle: SUED - Pumpe/)).toBeInTheDocument();
    expect(await screen.findByText('Strom (gewerblich) Kostenstelle 10108')).toBeInTheDocument();
    expect(screen.getByText(/Kein Eigentuemer/)).toBeInTheDocument();
  });

  it('gruppiert nach Empfänger mit Griffen statt Reihenfolge-Nummer', async () => {
    mockApi();
    renderWithRouter(<BillingCircleDetailPage />);
    expect(await screen.findByRole('group', { name: 'Empfänger „Nord KG“' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Empfänger „Nord KG“ verschieben' }),
    ).toBeInTheDocument();
    // Standardmäßig eingeklappt: Positionen erst nach Klick auf den Empfänger.
    const kopf = screen.getByRole('button', { name: 'Nord KG' });
    expect(kopf).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: 'Position „Pumpe“ verschieben' })).toBeNull();
    fireEvent.click(kopf);
    expect(
      screen.getByRole('button', { name: 'Position „Pumpe“ verschieben' }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Position Pumpe bearbeiten' }));
    expect(await screen.findByLabelText('Bezeichnung')).toHaveValue('Pumpe');
    expect(screen.queryByLabelText('Reihenfolge')).not.toBeInTheDocument();
  });

  it('legt eine Restposition mit Empfänger und Kostenstelle an', async () => {
    mockApi();
    let body: unknown = null;
    server.use(
      http.post('/api/v1/billing-circles/1/positions', async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({}, { status: 201 });
      }),
    );
    renderWithRouter(<BillingCircleDetailPage />);
    fireEvent.click(await screen.findByRole('button', { name: /Position hinzufügen/ }));
    fireEvent.change(await screen.findByLabelText('Bezeichnung'), { target: { value: 'Rest' } });
    fireEvent.change(screen.getByLabelText('Art'), { target: { value: 'rest' } });
    await waitFor(() =>
      expect(screen.getByRole('option', { name: 'Nord KG' })).toBeInTheDocument(),
    );
    fireEvent.change(screen.getByLabelText('Empfänger'), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText('Kostenstelle'), { target: { value: '10101' } });
    fireEvent.change(screen.getByLabelText('Gültig ab'), { target: { value: '2026-08-01' } });
    fireEvent.click(screen.getByRole('button', { name: /^Speichern$/ }));
    await waitFor(() => expect(body).not.toBeNull());
    expect(body).toMatchObject({
      label: 'Rest',
      kind: 'rest',
      owner_id: 3,
      kostenstelle: 10101,
      measuring_point_id: null,
      valid_from: '2026-08-01',
      valid_to: null,
    });
  });

  it('meldet im Formular, wenn die Auswahllisten nicht geladen werden konnten', async () => {
    mockApi();
    server.use(
      http.get('/api/v1/billing-circles/recipients', () =>
        HttpResponse.json({ title: 'Kaputt', status: 500 }, { status: 500 }),
      ),
      http.get('/api/v1/measuring-points', () => HttpResponse.error()),
    );
    renderWithRouter(<BillingCircleDetailPage />);
    fireEvent.click(await screen.findByRole('button', { name: /Position hinzufügen/ }));
    expect(await screen.findByText('Messstellen konnten nicht geladen werden.')).toBeVisible();
    fireEvent.change(screen.getByLabelText('Art'), { target: { value: 'rest' } });
    expect(await screen.findByText('Kaputt')).toBeVisible();
  });

  it('sucht die Messstelle einer neuen Position per Suchfeld', async () => {
    mockApi();
    let body: unknown = null;
    server.use(
      http.get('/api/v1/measuring-points', () =>
        HttpResponse.json([
          { id: 7, name: 'Stall B', type: 'electricity', physical_meters: [] },
          { id: 8, name: 'Werkstatt', type: 'electricity', physical_meters: [] },
          { id: 9, name: 'Brunnen', type: 'water', physical_meters: [] },
        ]),
      ),
      http.post('/api/v1/billing-circles/1/positions', async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({}, { status: 201 });
      }),
    );
    const user = userEvent.setup();
    renderWithRouter(<BillingCircleDetailPage />);
    await user.click(await screen.findByRole('button', { name: /Position hinzufügen/ }));
    await user.type(await screen.findByLabelText('Bezeichnung'), 'Werkstatt');
    await user.click(screen.getByRole('button', { name: /Messstelle/ }));
    // Suchfeld hat nach dem Öffnen den Fokus, man kann direkt tippen.
    expect(screen.getByPlaceholderText('Suchen…')).toHaveFocus();
    await user.keyboard('werk');
    expect(screen.queryByRole('button', { name: 'Stall B' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Brunnen' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Werkstatt' }));
    fireEvent.change(screen.getByLabelText('Gültig ab'), { target: { value: '2026-08-01' } });
    await user.click(screen.getByRole('button', { name: /^Speichern$/ }));
    await waitFor(() => expect(body).not.toBeNull());
    expect(body).toMatchObject({ kind: 'meter', measuring_point_id: 8 });
  });

  it('findet die Messstelle auch über die Zählernummer, auch eines ausgebauten Zählers', async () => {
    mockApi();
    const zaehler = (serial_number: string, removed_at: string | null) => ({
      id: serial_number.length,
      serial_number,
      installed_at: '2020-01-01',
      removed_at,
      transformer_factor: null,
      registers: [],
    });
    server.use(
      http.get('/api/v1/measuring-points', () =>
        HttpResponse.json([
          {
            id: 7,
            name: 'Stall B',
            type: 'electricity',
            physical_meters: [zaehler('TEST-NEU-1', null), zaehler('TEST-ALT-9', '2024-05-01')],
          },
          {
            id: 8,
            name: 'Werkstatt',
            type: 'electricity',
            physical_meters: [zaehler('TEST-2', null)],
          },
        ]),
      ),
    );
    const user = userEvent.setup();
    renderWithRouter(<BillingCircleDetailPage />);
    await user.click(await screen.findByRole('button', { name: /Position hinzufügen/ }));
    await user.click(await screen.findByRole('button', { name: /Messstelle/ }));
    // Eingebaute Nummer steht in der Zeile, die ausgebaute nicht.
    expect(screen.getByText('TEST-NEU-1')).toBeInTheDocument();
    expect(screen.queryByText(/TEST-ALT-9/)).not.toBeInTheDocument();

    await user.keyboard('test-neu');
    expect(screen.getByRole('button', { name: /Stall B/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Werkstatt/ })).not.toBeInTheDocument();

    const suche = screen.getByPlaceholderText('Suchen…');
    await user.clear(suche);
    await user.type(suche, 'alt-9');
    expect(screen.getByRole('button', { name: /Stall B/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Werkstatt/ })).not.toBeInTheDocument();
  });

  it('verlangt eine Messstelle, bevor gespeichert wird', async () => {
    mockApi();
    let posted = false;
    server.use(
      http.post('/api/v1/billing-circles/1/positions', () => {
        posted = true;
        return HttpResponse.json({}, { status: 201 });
      }),
    );
    renderWithRouter(<BillingCircleDetailPage />);
    fireEvent.click(await screen.findByRole('button', { name: /Position hinzufügen/ }));
    fireEvent.change(await screen.findByLabelText('Bezeichnung'), { target: { value: 'X' } });
    fireEvent.change(screen.getByLabelText('Gültig ab'), { target: { value: '2026-08-01' } });
    fireEvent.click(screen.getByRole('button', { name: /^Speichern$/ }));
    expect(await screen.findByText('Bitte eine Messstelle wählen.')).toBeInTheDocument();
    expect(posted).toBe(false);
  });
});
