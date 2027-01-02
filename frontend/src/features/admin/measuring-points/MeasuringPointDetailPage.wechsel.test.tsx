/**
 * Wechsel zwischen Messstellen, ohne die Seite zu verlassen (Suche, Zurück-Taste):
 * Nie dürfen Daten der einen unter der Adresse oder dem Namen der anderen stehen.
 */

import { http, HttpResponse } from 'msw';
import { expect, it, vi } from 'vitest';
import { Link, Route, Routes } from 'react-router';
import { act, fireEvent, screen } from '@testing-library/react';

import { renderWithRouter } from '@/tests/render';
import { server } from '@/tests/server';
import type { MeasuringPointRead } from '@/lib/types';

vi.mock('@/features/auth/auth-context', () => ({
  useAuth: () => ({
    me: { id: 1, username: 'admin', role: 'admin', is_active: true },
    loading: false,
    login: vi.fn(),
    logout: vi.fn(),
    refresh: vi.fn(),
  }),
}));

vi.mock('@/components/LocationMapSheet', () => ({
  LocationMapSheet: () => null,
}));

vi.mock('./QrCodeCard', () => ({
  QrCodeCard: () => null,
}));

vi.mock('./MpAccessCard', () => ({
  MpAccessCard: () => null,
}));

if (!('ResizeObserver' in globalThis)) {
  (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = class ResizeObserverStub {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
}

import { MeasuringPointDetailPage } from './MeasuringPointDetailPage';

// --- Fixtures -------------------------------------------------------------

const _baseRegister = {
  is_active: true,
  max_value: '0',
  accepts_deliveries: false,
};

const HALLE_1: MeasuringPointRead = {
  id: 1,
  name: 'Hauptzähler Strom',
  type: 'electricity',
  heating_source: null,
  location_id: null,
  location_name: null,
  main_location_id: null,
  main_location_name: null,
  contract_number: null,
  market_location: null,
  installation_location: null,
  current_owner_id: null,
  current_owner_name: null,
  current_supplier_id: null,
  current_supplier_name: null,
  current_mieter_id: null,
  current_mieter_name: null,
  kostenstelle: null,
  is_bidirectional: false,
  has_dual_tariff: false,
  transformer_factor: null,
  tank_capacity: null,
  physical_meters: [
    {
      id: 10,
      serial_number: 'SN-1',
      installed_at: '2025-01-15',
      removed_at: null,
      transformer_factor: null,
      registers: [{ id: 100, obis_code: '1.8.0', label: 'Bezug', unit: 'kWh', ..._baseRegister }],
    },
  ],
};

const HALLE_2: MeasuringPointRead = { ...HALLE_1, id: 2, name: 'Halle 2' };

function mockPoint(mp: MeasuringPointRead, consumption: () => Response): void {
  const base = `/api/v1/measuring-points/${mp.id}`;
  server.use(
    http.get(base, () => HttpResponse.json(mp)),
    http.get(`${base}/consumption`, consumption),
    http.get(`${base}/state`, () => HttpResponse.json([])),
    http.get(`${base}/notes`, () => HttpResponse.json([])),
    http.get('/api/v1/locations', () => HttpResponse.json([])),
  );
}

function renderPages(): void {
  renderWithRouter(
    <>
      <Link to="/admin/messstellen/1">zu 1</Link>
      <Link to="/admin/messstellen/2">zu 2</Link>
      <Routes>
        <Route path="/admin/messstellen/:id" element={<MeasuringPointDetailPage />} />
      </Routes>
    </>,
    { initialEntries: ['/admin/messstellen/1'] },
  );
}

const ONE_POINT = [
  {
    period_start: '2026-11-30',
    period_end: '2026-12-31',
    register_id: 100,
    obis_code: '1.8.0',
    consumption: '4711',
    unit: 'kWh',
  },
];

it('zeigt nach einem Ladefehler nicht den Verbrauch der vorigen Messstelle', async () => {
  mockPoint(HALLE_1, () => HttpResponse.json(ONE_POINT));
  mockPoint(HALLE_2, () => HttpResponse.json({ title: 'Kaputt', status: 500 }, { status: 500 }));
  renderPages();
  expect((await screen.findAllByText(/4\.711/)).length).toBeGreaterThan(0);

  fireEvent.click(screen.getByText('zu 2'));

  expect(await screen.findByRole('heading', { name: /Halle 2/ })).toBeInTheDocument();
  expect(await screen.findByText('Kaputt')).toBeInTheDocument();
  expect(screen.queryByText(/4\.711/)).not.toBeInTheDocument();
});

it('verwirft die späte Antwort einer schon verlassenen Messstelle', async () => {
  mockPoint(HALLE_1, () => HttpResponse.json([]));
  mockPoint(HALLE_2, () => HttpResponse.json([]));
  let answerLate = (): void => undefined;
  const late = new Promise<void>((resolve) => {
    answerLate = resolve;
  });
  server.use(
    http.get('/api/v1/measuring-points/2', async () => {
      await late;
      return HttpResponse.json(HALLE_2);
    }),
  );
  renderPages();
  await screen.findByRole('heading', { name: /Hauptzähler Strom/ });

  fireEvent.click(screen.getByText('zu 2'));
  fireEvent.click(screen.getByText('zu 1'));
  const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 80));
  await act(settle); // Messstelle 1 ist wieder geladen, erst dann kommt die alte Antwort.
  await act(async () => {
    answerLate();
    await settle();
  });

  expect(await screen.findByRole('heading', { name: /Hauptzähler Strom/ })).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: /Halle 2/ })).not.toBeInTheDocument();
});
