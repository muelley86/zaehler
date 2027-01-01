/**
 * Tests für die Erfassen-Seite (MP-zentriert).
 *
 * Was abgedeckt wird:
 * 1. MP-Auswahl + Default auf erste MP mit aktiven Registern
 * 2. Stand-Modus: alle aktiven Register werden als eigene Zeile gerendert
 * 3. Wandlerfaktor-Hinweis erscheint bei MPs mit ``transformer_factor``
 * 4. Pill „Lieferung" erscheint nur bei MPs mit nachfüllbarem Register
 * 5. Submit ohne Werte → Inline-Error
 */

import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation, useNavigate, type Location } from 'react-router';

import { dashboardResponse } from '@/features/dashboard/testFixtures';
import * as overviewStore from '@/features/overview/overviewStore';
import { api } from '@/lib/api';
import { nowForInput, todayIso } from '@/lib/format';
import { resetOfflineDbForTests } from '@/lib/offline/db';
import { enqueueGroup, listItems } from '@/lib/offline/outbox';
import { SYNCED_EVENT } from '@/lib/offline/syncEngine';
import { renderWithRouter } from '@/tests/render';
import { server } from '@/tests/server';

import { endSavesOfOthers, resetRecordFormsForTests } from './formStore';
import { readDraft } from './recordDraft';
import { RecordPage } from './RecordPage';

const authState = vi.hoisted(() => ({ id: 1, role: 'admin' }));

vi.mock('@/features/auth/auth-context', () => ({
  useAuth: () => ({
    me: { id: authState.id, username: 'admin', role: authState.role, is_active: true },
    loading: false,
    login: vi.fn(),
    logout: vi.fn(),
    refresh: vi.fn(),
  }),
}));

const _baseRegister = {
  is_active: true,
  max_value: '0',
  accepts_deliveries: false,
};

function _mp(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: 1,
    name: 'Strom Hauptzähler',
    type: 'electricity',
    location_id: null,
    location_name: 'Keller',
    main_location_id: null,
    main_location_name: null,
    contract_number: null,
    market_location: null,
    installation_location: null,
    current_owner_id: null,
    current_owner_name: null,
    current_supplier_id: null,
    current_supplier_name: null,
    is_bidirectional: false,
    has_dual_tariff: false,
    tank_capacity: null,
    transformer_factor: null,
    heating_source: null,
    physical_meters: [
      {
        id: 10,
        serial_number: 'SN-1',
        installed_at: '2024-01-01',
        removed_at: null,
        registers: [{ id: 100, obis_code: '1.8.0', label: 'Bezug', unit: 'kWh', ..._baseRegister }],
      },
    ],
    ...overrides,
  };
}

function _mockListEndpoints(mps: ReturnType<typeof _mp>[]) {
  server.use(
    http.get('/api/v1/measuring-points', () => HttpResponse.json(mps)),
    http.get('/api/v1/measuring-points/:id/state', () => HttpResponse.json([])),
  );
}

// Gemerkte Eingaben eines Tests dürfen nicht im nächsten auftauchen.
beforeEach(() => {
  sessionStorage.clear();
  resetRecordFormsForTests();
  overviewStore.clearOverview();
  server.use(
    http.get('/api/v1/dashboard', () => HttpResponse.json(dashboardResponse({ items: [] }))),
    http.get('/api/v1/measuring-points/:id/notes', () => HttpResponse.json([])),
  );
});

const confirmButton = () => screen.getByRole('button', { name: 'Trotzdem speichern' });

/** Zeitpunkt, Foto und Notiz sind zugeklappt; danach steht das Feld da. */
function openRow(name: 'Zeitpunkt' | 'Foto' | 'Notiz') {
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${name} (?!hinzufügen)`) }));
}

describe('RecordPage', () => {
  it('zeigt empty-state, wenn es keine aktiven Register gibt', async () => {
    _mockListEndpoints([]);
    renderWithRouter(<RecordPage />);
    expect(await screen.findByText(/Keine aktiven Register/)).toBeInTheDocument();
  });

  it('rendert die erste MP als Default und zeigt jedes Register als eigene Zeile', async () => {
    _mockListEndpoints([
      _mp({
        physical_meters: [
          {
            id: 10,
            serial_number: 'SN-1',
            installed_at: '2024-01-01',
            removed_at: null,
            registers: [
              { id: 100, obis_code: '1.8.1', label: 'Bezug HT', unit: 'kWh', ..._baseRegister },
              { id: 101, obis_code: '1.8.2', label: 'Bezug NT', unit: 'kWh', ..._baseRegister },
            ],
          },
        ],
      }),
    ]);

    renderWithRouter(<RecordPage />);
    expect(await screen.findByText('Bezug HT')).toBeInTheDocument();
    expect(screen.getByText('Bezug NT')).toBeInTheDocument();
  });

  it('zeigt den Wandlerfaktor-Hinweis bei MPs mit transformer_factor', async () => {
    _mockListEndpoints([_mp({ transformer_factor: 50 })]);
    renderWithRouter(<RecordPage />);
    expect(await screen.findByText(/Wandlerfaktor ×50/)).toBeInTheDocument();
  });

  it('zeigt die Pill "Lieferung" nur bei nachfüllbarem Register', async () => {
    // Heizöl-MP mit Tank-Register
    const oilMP = _mp({
      id: 2,
      name: 'Heizöl',
      type: 'heating',
      heating_source: 'oil',
      transformer_factor: null,
      physical_meters: [
        {
          id: 20,
          serial_number: 'OIL-1',
          installed_at: '2024-01-01',
          removed_at: null,
          registers: [
            {
              id: 200,
              obis_code: 'heat.0',
              label: 'Tankstand',
              unit: 'L',
              ..._baseRegister,
              accepts_deliveries: true,
            },
          ],
        },
      ],
    });
    _mockListEndpoints([oilMP]);
    renderWithRouter(<RecordPage />);
    // Pill „Lieferung" sichtbar
    expect(await screen.findByRole('button', { name: /^Lieferung$/i })).toBeInTheDocument();
    // Pill „Stand" auch
    expect(screen.getByRole('button', { name: /^Stand$/i })).toBeInTheDocument();
  });

  it('Submit ohne Werte zeigt Inline-Fehler', async () => {
    _mockListEndpoints([_mp()]);
    const user = userEvent.setup();
    renderWithRouter(<RecordPage />);
    await screen.findByText('Bezug');
    await user.click(screen.getByRole('button', { name: /Speichern/i }));
    await waitFor(() =>
      expect(screen.getByTestId('record-error')).toHaveTextContent(/mindestens einen Wert/i),
    );
  });

  it('meldet Fehler in der Speichern-Leiste, damit sie auf dem Smartphone sichtbar sind', async () => {
    _mockListEndpoints([_mp()]);
    renderWithRouter(<RecordPage />);
    const button = await screen.findByRole('button', { name: /Speichern/ });
    fireEvent.click(button);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/mindestens einen Wert/i);
    expect(screen.getByTestId('save-bar')).toContainElement(alert);
    expect(screen.getByTestId('save-bar')).toContainElement(button);
  });

  it('wählt MP aus URL-Param ?mp= vor (QR-Scan-Deeplink)', async () => {
    _mockListEndpoints([
      _mp({ id: 1, name: 'Strom' }),
      _mp({
        id: 2,
        name: 'Wasser',
        type: 'water',
        physical_meters: [
          {
            id: 20,
            serial_number: 'W-1',
            installed_at: '2024-01-01',
            removed_at: null,
            registers: [
              { id: 200, obis_code: 'water', label: 'Wasser', unit: 'm³', ..._baseRegister },
            ],
          },
        ],
      }),
    ]);
    renderWithRouter(<RecordPage />, { initialEntries: ['/erfassen?mp=2'] });
    // MP 2 ist vorgewählt: Picker-Trigger zeigt Wasser, MP-1-Register "Bezug" fehlt.
    expect(await screen.findByRole('button', { name: 'Wasser' })).toBeInTheDocument();
    expect(screen.queryByText('Bezug')).not.toBeInTheDocument();
    // Internes Kürzel ohne OBIS-Kennzahl bleibt verborgen, die Einheit behält ihre Schreibweise.
    expect(screen.queryByText('water')).not.toBeInTheDocument();
    expect(await screen.findByText('m³')).toHaveClass('normal-case');
  });

  it('zeigt Hinweis, wenn ?mp= auf eine unbekannte ID zeigt', async () => {
    _mockListEndpoints([_mp({ id: 1, name: 'Strom' })]);
    renderWithRouter(<RecordPage />, { initialEntries: ['/erfassen?mp=999'] });
    expect(await screen.findByTestId('record-param-warning')).toHaveTextContent(/999/);
    // Default-MP greift trotzdem.
    expect(await screen.findByText('Bezug')).toBeInTheDocument();
  });

  it('haengt ein Foto an erfolgreiche Readings an und meldet Erfolg', async () => {
    _mockListEndpoints([_mp()]);
    const photoCalls: { url: string }[] = [];
    const readingBodies: { reading_at: string }[] = [];
    server.use(
      http.post('/api/v1/readings', async ({ request }) => {
        const body = (await request.json()) as { reading_at: string };
        readingBodies.push(body);
        return HttpResponse.json(
          {
            id: 555,
            register_id: 100,
            value: '123',
            reading_at: '2025-07-01T10:00:00',
            note: null,
            created_at: '2025-07-01T10:00:00Z',
            created_by_user_id: 1,
            created_by_username: 'admin',
            has_photo: false,
          },
          { status: 201 },
        );
      }),
      http.post('/api/v1/readings/:id/photos', ({ params }) => {
        // Body nicht lesen — request.arrayBuffer()/formData() ist mit
        // FormData in jsdom flaky (haengt CI gelegentlich). Es reicht
        // zu wissen, dass der PUT mit der erwarteten ID stattfand.
        photoCalls.push({ url: String(params['id']) });
        return HttpResponse.json({
          id: Number(params['id']),
          register_id: 100,
          value: '123',
          reading_at: '2025-07-01T10:00:00',
          note: null,
          created_at: '2025-07-01T10:00:00Z',
          created_by_user_id: 1,
          created_by_username: 'admin',
          has_photo: true,
        });
      }),
    );

    const user = userEvent.setup();
    renderWithRouter(<RecordPage />);
    await screen.findByText('Bezug');

    const input = screen.getByPlaceholderText(/leer = nicht erfassen/i);
    await user.type(input, '123');

    openRow('Foto');
    const fileInput = screen.getByTestId('record-photo-camera-input');
    const file = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'meter.jpg', {
      type: 'image/jpeg',
    });
    // fireEvent.change statt user.upload: user.upload prueft Sichtbarkeit
    // des Inputs, unser File-Input ist aber per Design "display: none".
    fireEvent.change(fileInput, { target: { files: [file] } });
    await waitFor(() => expect(screen.getByAltText('Vorschau')).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: /^Speichern$/i }));

    await waitFor(
      () => {
        const err = screen.queryByTestId('record-error');
        if (err) throw new Error(`record-error: ${err.textContent}`);
        const success = screen.queryByTestId('record-success');
        if (!success) throw new Error('still busy');
        expect(success).toHaveTextContent(/Foto angehängt/);
      },
      { timeout: 5000 },
    );
    expect(photoCalls).toEqual([{ url: '555' }]);
    // Regression: reading_at muss als aware ISO mit Z gesendet werden,
    // sonst lehnt das Backend lokale Zeiten aus Zonen oestlich von UTC
    // mit 422 ("reading_at darf nicht in der Zukunft liegen") ab.
    expect(readingBodies).toHaveLength(1);
    expect(readingBodies[0]?.reading_at).toMatch(/Z$/);
  });

  it('zeigt einen Platzhalter, wenn die Foto-Vorschau nicht dekodiert werden kann', async () => {
    _mockListEndpoints([_mp()]);

    renderWithRouter(<RecordPage />);
    await screen.findByText('Bezug');

    openRow('Foto');
    const fileInput = screen.getByTestId('record-photo-camera-input');
    const file = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'meter.heic', {
      type: 'image/heic',
    });
    fireEvent.change(fileInput, { target: { files: [file] } });

    // Die Vorschau erscheint zunächst als <img> mit blob:-URL …
    const img = await screen.findByAltText('Vorschau');
    // … kann der Browser das Bild aber nicht dekodieren (z. B. HEIC auf dem
    // Desktop), greift onError und ersetzt es durch den Platzhalter (#291).
    fireEvent.error(img);

    expect(await screen.findByText('Vorschau n. verfügbar')).toBeInTheDocument();
    expect(screen.queryByAltText('Vorschau')).not.toBeInTheDocument();
  });

  it('ruft navigator.geolocation auf, wenn ein Foto hochgeladen wird', async () => {
    _mockListEndpoints([_mp()]);
    // navigator.geolocation in jsdom mocken — wir verifizieren ueber den
    // Spy, dass die Geraete-Position-Abfrage stattfindet. Body-Inhalt der
    // Multipart-FormData parsen ist mit MSW + jsdom flaky (request.arrayBuffer
    // haengt auf CI) — der Spy beweist denselben Pfad ohne dieses Risiko.
    const getCurrentPositionMock = vi.fn(
      (success: (pos: { coords: { latitude: number; longitude: number } }) => void) => {
        success({ coords: { latitude: 48.137154, longitude: 11.576124 } });
      },
    );
    Object.defineProperty(globalThis.navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition: getCurrentPositionMock },
    });

    const photoUrls: string[] = [];
    server.use(
      http.post('/api/v1/readings', () =>
        HttpResponse.json(
          {
            id: 888,
            register_id: 100,
            value: '123',
            reading_at: '2025-07-01T10:00:00',
            note: null,
            created_at: '2025-07-01T10:00:00Z',
            created_by_user_id: 1,
            created_by_username: 'admin',
            has_photo: false,
            photo_lat: null,
            photo_lon: null,
          },
          { status: 201 },
        ),
      ),
      http.post('/api/v1/readings/:id/photos', ({ params }) => {
        photoUrls.push(String(params['id']));
        return HttpResponse.json({
          id: 888,
          register_id: 100,
          value: '123',
          reading_at: '2025-07-01T10:00:00',
          note: null,
          created_at: '2025-07-01T10:00:00Z',
          created_by_user_id: 1,
          created_by_username: 'admin',
          has_photo: true,
          photo_lat: 48.137154,
          photo_lon: 11.576124,
        });
      }),
    );

    const user = userEvent.setup();
    renderWithRouter(<RecordPage />);
    await screen.findByText('Bezug');
    await user.type(screen.getByPlaceholderText(/leer = nicht erfassen/i), '123');
    openRow('Foto');
    const fileInput = screen.getByTestId('record-photo-camera-input');
    fireEvent.change(fileInput, {
      target: { files: [new File([new Uint8Array([0xff])], 'a.jpg', { type: 'image/jpeg' })] },
    });
    await waitFor(() => expect(screen.getByAltText('Vorschau')).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: /^Speichern$/i }));

    await waitFor(() => expect(photoUrls).toEqual(['888']), { timeout: 5000 });
    expect(getCurrentPositionMock).toHaveBeenCalled();
  });

  it('zeigt eine Warnung, wenn der Foto-Upload scheitert (Reading bleibt erhalten)', async () => {
    _mockListEndpoints([_mp()]);
    server.use(
      http.post('/api/v1/readings', () =>
        HttpResponse.json(
          {
            id: 777,
            register_id: 100,
            value: '123',
            reading_at: '2025-07-01T10:00:00',
            note: null,
            created_at: '2025-07-01T10:00:00Z',
            created_by_user_id: 1,
            created_by_username: 'admin',
            has_photo: false,
          },
          { status: 201 },
        ),
      ),
      http.post('/api/v1/readings/:id/photos', () =>
        HttpResponse.json(
          { title: 'Unsupported image format', status: 415, detail: 'HEIC nicht erlaubt.' },
          { status: 415 },
        ),
      ),
    );

    const user = userEvent.setup();
    renderWithRouter(<RecordPage />);
    await screen.findByText('Bezug');
    await user.type(screen.getByPlaceholderText(/leer = nicht erfassen/i), '123');
    openRow('Foto');
    const fileInput = screen.getByTestId('record-photo-camera-input');
    fireEvent.change(fileInput, {
      target: { files: [new File([new Uint8Array([0])], 'x.heic', { type: 'image/heic' })] },
    });
    await waitFor(() => expect(screen.getByAltText('Vorschau')).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: /^Speichern$/i }));

    await waitFor(() =>
      expect(screen.getByTestId('record-photo-warning')).toHaveTextContent(/HEIC/),
    );
    // Reading-Erfolg trotzdem da, aber ohne "Foto angehängt".
    expect(screen.getByTestId('record-success')).toBeInTheDocument();
    expect(screen.getByTestId('record-success')).not.toHaveTextContent(/Foto angehängt/);
  });

  // Regression: Bug "QR-Scan navigiert nicht zur richtigen MP". Ein per
  // navigate('/erfassen?mp=N') gesetzter Param muss auch dann greifen, wenn
  // bereits eine andere MP ausgewählt ist (typisch nach In-App-Scan).
  it('wechselt die MP, wenn ?mp= nachträglich per navigate gesetzt wird', async () => {
    _mockListEndpoints([
      _mp({ id: 1, name: 'Strom' }),
      _mp({
        id: 2,
        name: 'Wasser',
        type: 'water',
        physical_meters: [
          {
            id: 20,
            serial_number: 'W-1',
            installed_at: '2024-01-01',
            removed_at: null,
            registers: [
              { id: 200, obis_code: 'water', label: 'Wasser', unit: 'm³', ..._baseRegister },
            ],
          },
        ],
      }),
    ]);

    function ScanTrigger() {
      const navigate = useNavigate();
      return (
        <button type="button" onClick={() => void navigate('/erfassen?mp=2')}>
          simulate-scan
        </button>
      );
    }

    const user = userEvent.setup();
    renderWithRouter(
      <>
        <ScanTrigger />
        <RecordPage />
      </>,
      { initialEntries: ['/erfassen'] },
    );

    // Default-MP (Strom) wird zuerst geladen.
    expect(await screen.findByText('Bezug')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Strom' })).toBeInTheDocument();

    // Scan simulieren: navigate setzt ?mp=2.
    await user.click(screen.getByRole('button', { name: 'simulate-scan' }));

    // MP 2 muss aktiv werden — Bezug-Register verschwindet, Trigger zeigt Wasser.
    await waitFor(() => expect(screen.queryByText('Bezug')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Wasser' })).toBeInTheDocument();
  });

  // Nach einem App-Update lädt der Service Worker die Seite neu. Ohne gemerkte
  // Auswahl stünde dann still die erste Messstelle da, der Stand landete falsch.
  describe('Auswahl nach dem Neuladen', () => {
    const points = [
      _mp({ id: 1, name: 'Strom' }),
      _mp({ id: 2, name: 'Strom Werkstatt' }),
      _mp({ id: 3, name: 'Strom Scheune' }),
    ];

    /** Lädt `/erfassen` neu: neuer Baum, derselbe Verlaufseintrag. */
    async function openAndReload(start: string, mpId: number, act?: () => Promise<void>) {
      _mockListEndpoints(points);
      let entry: Location | null = null;
      function Probe() {
        entry = useLocation();
        return null;
      }
      const ui = (
        <>
          <Probe />
          <RecordPage />
        </>
      );
      const first = render(<MemoryRouter initialEntries={[start]}>{ui}</MemoryRouter>);
      await screen.findByText('Bezug');
      await act?.();
      await waitFor(() => expect(entry).toMatchObject({ search: '', state: { mpId } }));
      first.unmount();
      render(<MemoryRouter initialEntries={[entry!]}>{ui}</MemoryRouter>);
      await screen.findByText('Bezug');
    }

    it('behält die Messstelle aus dem Link', async () => {
      await openAndReload('/erfassen?mp=2', 2);
      expect(screen.getByRole('button', { name: 'Strom Werkstatt' })).toBeInTheDocument();
    });

    it('behält die von Hand gewählte Messstelle', async () => {
      const user = userEvent.setup();
      await openAndReload('/erfassen?mp=2', 3, async () => {
        await user.click(screen.getByRole('button', { name: 'Strom Werkstatt' }));
        await user.click(await screen.findByRole('button', { name: 'Strom Scheune' }));
      });
      expect(screen.getByRole('button', { name: 'Strom Scheune' })).toBeInTheDocument();
    });

    it('nimmt die erste, wenn die gemerkte nicht mehr da ist', async () => {
      _mockListEndpoints(points);
      render(
        <MemoryRouter initialEntries={[{ pathname: '/erfassen', state: { mpId: 99 } }]}>
          <RecordPage />
        </MemoryRouter>,
      );
      expect(await screen.findByRole('button', { name: 'Strom' })).toBeInTheDocument();
    });
  });

  it('fordert einen Erfasser ohne Messstellen nicht auf, selbst eine anzulegen', async () => {
    authState.role = 'recorder';
    try {
      _mockListEndpoints([]);
      renderWithRouter(<RecordPage />);
      expect(await screen.findByText(/Admin/)).toBeInTheDocument();
      expect(screen.queryByText(/Lege zuerst/)).not.toBeInTheDocument();
    } finally {
      authState.role = 'admin';
    }
  });

  it('historischer Monatswert: reading_at wird ans Monatsende gelegt', async () => {
    _mockListEndpoints([_mp()]);
    const bodies: { reading_at: string }[] = [];
    server.use(
      http.post('/api/v1/readings', async ({ request }) => {
        bodies.push((await request.json()) as { reading_at: string });
        return HttpResponse.json(
          {
            id: 1,
            register_id: 100,
            value: '5',
            reading_at: '2024-05-31T12:00:00Z',
            note: null,
            created_at: '2024-05-31T12:00:00Z',
            created_by_user_id: 1,
            created_by_username: 'admin',
            has_photo: false,
            photos: [],
          },
          { status: 201 },
        );
      }),
    );

    const user = userEvent.setup();
    renderWithRouter(<RecordPage />);
    await screen.findByText('Bezug');

    openRow('Zeitpunkt');
    await user.click(screen.getByRole('button', { name: 'Monatsende' }));
    fireEvent.change(screen.getByLabelText(/Abrechnungsmonat/i), { target: { value: '2024-05' } });
    await user.type(screen.getByPlaceholderText(/leer = nicht erfassen/i), '5');
    await user.click(screen.getByRole('button', { name: /^Speichern$/i }));

    await waitFor(() => expect(bodies).toHaveLength(1));
    // 2024-05 -> Monatsende 31.05. (lokal Mittag), Datum stabil unabhängig von TZ.
    expect(bodies[0]!.reading_at).toMatch(/^2024-05-31/);
  });

  it('historischer Monatswert: Vormonat vorbelegt, laufender und künftige Monate gesperrt', async () => {
    _mockListEndpoints([_mp()]);
    const posts = vi.fn();
    server.use(
      http.post('/api/v1/readings', () => {
        posts();
        return HttpResponse.json({ id: 1 }, { status: 201 });
      }),
    );
    const now = new Date();
    const key = (offset: number) => {
      const d = new Date(now.getFullYear(), now.getMonth() + offset, 1);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    };
    const user = userEvent.setup();
    renderWithRouter(<RecordPage />);
    await screen.findByText('Bezug');
    openRow('Zeitpunkt');
    await user.click(screen.getByRole('button', { name: 'Monatsende' }));

    const month = screen.getByLabelText(/Abrechnungsmonat/i);
    expect(month).toHaveValue(key(-1));
    expect(month).toHaveAttribute('max', key(-1));

    // Browser ohne Monatsauswahl (Firefox/Safari am Desktop) beachten `max` nicht.
    fireEvent.change(month, { target: { value: key(1) } });
    await user.type(screen.getByPlaceholderText(/leer = nicht erfassen/i), '5');
    fireEvent.submit(month.closest('form')!);

    expect(await screen.findByTestId('record-error')).toHaveTextContent(/abgeschlossenen Monat/i);
    expect(posts).not.toHaveBeenCalled();
  });

  it('scheitert das zweite Register, bleibt nur dieses im Formular', async () => {
    _mockListEndpoints([
      _mp({
        physical_meters: [
          {
            id: 10,
            serial_number: 'SN-1',
            installed_at: '2024-01-01',
            removed_at: null,
            registers: [
              { id: 100, obis_code: '1.8.1', label: 'Bezug HT', unit: 'kWh', ..._baseRegister },
              { id: 101, obis_code: '1.8.2', label: 'Bezug NT', unit: 'kWh', ..._baseRegister },
            ],
          },
        ],
      }),
    ]);
    const posted: number[] = [];
    const photoTargets: string[] = [];
    let failNt = true;
    server.use(
      http.post('/api/v1/readings', async ({ request }) => {
        const { register_id } = (await request.json()) as { register_id: number };
        posted.push(register_id);
        if (register_id === 101 && failNt) {
          return HttpResponse.json({ title: 'NT abgelehnt', status: 409 }, { status: 409 });
        }
        return HttpResponse.json({ id: register_id + 1000 }, { status: 201 });
      }),
      http.post('/api/v1/readings/:id/photos', ({ params }) => {
        photoTargets.push(String(params['id']));
        return HttpResponse.json({ id: 1 }, { status: 201 });
      }),
    );
    const user = userEvent.setup();
    renderWithRouter(<RecordPage />);
    await screen.findByText('Bezug HT');
    const fields = screen.getAllByPlaceholderText(/leer = nicht erfassen/i);
    await user.type(fields[0]!, '10');
    await user.type(fields[1]!, '20');
    openRow('Foto');
    await user.upload(
      screen.getByTestId('record-photo-gallery-input'),
      new File(['x'], 'z.jpg', { type: 'image/jpeg' }),
    );

    await user.click(screen.getByRole('button', { name: /^Speichern$/i }));

    const error = await screen.findByTestId('record-error');
    expect(error).toHaveTextContent('NT abgelehnt');
    expect(error).toHaveTextContent(/Bereits gespeichert: Bezug HT/);
    expect(fields[0]).toHaveValue('');
    expect(fields[1]).toHaveValue('20');
    expect(photoTargets).toEqual(['1100']);

    failNt = false;
    await user.click(screen.getByRole('button', { name: /^Speichern$/i }));
    await screen.findByTestId('record-success');
    expect(posted).toEqual([100, 101, 101]);
    expect(photoTargets).toEqual(['1100', '1101']);
  });
});

describe('RecordPage — Offline-Erfassung', () => {
  it('Netzfehler beim Speichern → Eintrag landet in der Offline-Queue, Toast, leeres Formular', async () => {
    globalThis.indexedDB = new IDBFactory();
    resetOfflineDbForTests();
    _mockListEndpoints([_mp()]);
    server.use(http.post('/api/v1/readings', () => HttpResponse.error()));

    const user = userEvent.setup();
    renderWithRouter(<RecordPage />);
    await screen.findByText('Bezug');

    const input = screen.getByPlaceholderText(/leer = nicht erfassen/i);
    await user.type(input, '123');
    await user.click(screen.getByRole('button', { name: /^Speichern$/i }));

    await waitFor(() =>
      expect(screen.getByTestId('record-success')).toHaveTextContent(/offline gespeichert/i),
    );
    const items = await listItems(1);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      registerId: 100,
      value: '123',
      status: 'pending',
      mpName: 'Strom Hauptzähler',
      userId: 1,
    });
    expect(screen.getByPlaceholderText(/leer = nicht erfassen/i)).toHaveValue('');
  });

  const STATE_100 = {
    register_id: 100,
    physical_meter_id: 10,
    obis_code: '1.8.0',
    label: 'Bezug',
    unit: 'kWh',
    is_active: true,
    accepts_deliveries: false,
    last_reading_at: '2026-07-01T10:00:00Z',
    last_reading_value: '100',
    current_value: '100',
    refilled_since: '0',
  };

  const PENDING_120 = {
    registerId: 100,
    mpName: 'Strom Hauptzähler',
    registerLabel: 'Bezug',
    registerUnit: 'kWh',
    obisCode: '1.8.0',
    value: '120',
    readingAt: '2026-07-10T10:00:00Z',
    note: null,
  };

  it('überlagert den letzten Stand mit neuerem Offline-Wert („ausstehend")', async () => {
    globalThis.indexedDB = new IDBFactory();
    resetOfflineDbForTests();
    server.use(
      http.get('/api/v1/measuring-points', () => HttpResponse.json([_mp()])),
      http.get('/api/v1/measuring-points/:id/state', () => HttpResponse.json([STATE_100])),
    );
    await enqueueGroup({ userId: 1, readings: [PENDING_120], photos: [] });

    renderWithRouter(<RecordPage />);

    await screen.findByText(/ausstehend/i);
    expect(screen.getByPlaceholderText(/leer = nicht erfassen/i)).toHaveAccessibleDescription(
      /ausstehend 120 kWh/,
    );
  });

  it('Offline-Plausibilität vergleicht gegen den ausstehenden Offline-Wert', async () => {
    globalThis.indexedDB = new IDBFactory();
    resetOfflineDbForTests();
    server.use(
      http.get('/api/v1/measuring-points', () => HttpResponse.json([_mp()])),
      http.get('/api/v1/measuring-points/:id/state', () => HttpResponse.json([STATE_100])),
      http.post('/api/v1/readings', () => HttpResponse.error()),
    );
    await enqueueGroup({ userId: 1, readings: [PENDING_120], photos: [] });

    const user = userEvent.setup();
    renderWithRouter(<RecordPage />);
    // Erst warten, bis der Outbox-Overlay geladen ist.
    await screen.findByText(/ausstehend/i);

    await user.type(screen.getByPlaceholderText(/leer = nicht erfassen/i), '110');
    await user.click(screen.getByRole('button', { name: /^Speichern$/i }));

    // 110 > 100 (Serverstand), aber < 120 (ausstehend) — die Warnung kann
    // nur vom Outbox-Overlay kommen.
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /letzten bekannten Stand \(120 kWh\)/,
    );
    await user.click(confirmButton());
    await waitFor(() =>
      expect(screen.getByTestId('record-success')).toHaveTextContent(/offline gespeichert/i),
    );
  });
});

describe('RecordPage — gemerkte Eingaben', () => {
  const TWO_REGISTERS = _mp({
    physical_meters: [
      {
        id: 10,
        serial_number: 'SN-1',
        installed_at: '2024-01-01',
        removed_at: null,
        registers: [
          { id: 100, obis_code: '1.8.1', label: 'Bezug HT', unit: 'kWh', ..._baseRegister },
          { id: 101, obis_code: '1.8.2', label: 'Bezug NT', unit: 'kWh', ..._baseRegister },
        ],
      },
    ],
  });
  const fields = () => screen.getAllByPlaceholderText(/leer = nicht erfassen/i);
  const saveButton = () => screen.getByRole('button', { name: /^Speichern$/i });

  /** Öffnet die Zeile und wählt einen eigenen Zeitpunkt. */
  function chooseDate(value = nowForInput()) {
    openRow('Zeitpunkt');
    fireEvent.click(screen.getByRole('button', { name: 'Datum und Uhrzeit' }));
    fireEvent.change(screen.getByLabelText(/Ablesedatum/), { target: { value } });
  }
  const expectNow = () =>
    expect(screen.getByRole('button', { name: 'Zeitpunkt Jetzt' })).toBeInTheDocument();

  async function open() {
    const view = renderWithRouter(<RecordPage />);
    await screen.findByText('Bezug HT');
    return view;
  }

  function belowPrevious() {
    return HttpResponse.json(
      {
        title: 'Plausibilität',
        detail: 'Wert ist kleiner als der vorherige.',
        status: 400,
        acknowledge_field: 'acknowledge_warnings',
      },
      { status: 400 },
    );
  }

  it('stellt getippte Werte nach dem Neuladen wieder her', async () => {
    _mockListEndpoints([TWO_REGISTERS]);
    const user = userEvent.setup();
    const first = await open();
    await user.type(fields()[0]!, '12,5');
    openRow('Notiz');
    await user.type(screen.getByLabelText(/^Notiz/), 'Keller');
    first.unmount();

    await open();
    expect(fields()[0]).toHaveValue('12,5');
    expect(fields()[1]).toHaveValue('');
    openRow('Notiz');
    expect(screen.getByLabelText(/^Notiz/)).toHaveValue('Keller');
  });

  it('löscht den Entwurf eines gespeicherten Registers', async () => {
    _mockListEndpoints([TWO_REGISTERS]);
    server.use(
      http.post('/api/v1/readings', async ({ request }) => {
        const { register_id } = (await request.json()) as { register_id: number };
        return register_id === 101
          ? HttpResponse.json({ title: 'NT abgelehnt', status: 409 }, { status: 409 })
          : HttpResponse.json({ id: 1 }, { status: 201 });
      }),
    );
    const user = userEvent.setup();
    const first = await open();
    await user.type(fields()[0]!, '10');
    await user.type(fields()[1]!, '20');
    await user.click(saveButton());
    await screen.findByTestId('record-error');
    first.unmount();

    await open();
    expect(fields()[0]).toHaveValue('');
    expect(fields()[1]).toHaveValue('20');
  });

  it('vergisst einen gespeicherten Stand auch, wenn die Seite beim Foto-Hochladen verlassen wird', async () => {
    _mockListEndpoints([TWO_REGISTERS]);
    server.use(http.post('/api/v1/readings', () => HttpResponse.json({ id: 1 }, { status: 201 })));
    // Hochladen, das nie fertig wird: So bleibt die Seite mitten in den Fotos stehen.
    const upload = vi.spyOn(api, 'upload').mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    const first = await open();
    await user.type(fields()[0]!, '10');
    openRow('Foto');
    await user.upload(
      screen.getByTestId('record-photo-gallery-input'),
      new File(['x'], 'z.jpg', { type: 'image/jpeg' }),
    );
    await user.click(saveButton());
    await waitFor(() => expect(upload).toHaveBeenCalled());
    first.unmount();
    resetRecordFormsForTests(); // wie ein Neuladen

    await open();
    expect(fields()[0]).toHaveValue('');
    upload.mockRestore();
  });

  it('sendet nach der Rückfrage nur das bestätigte Register noch einmal', async () => {
    _mockListEndpoints([TWO_REGISTERS]);
    const posted: [number, boolean][] = [];
    server.use(
      http.post('/api/v1/readings', async ({ request }) => {
        const body = (await request.json()) as {
          register_id: number;
          acknowledge_warnings: boolean;
        };
        posted.push([body.register_id, body.acknowledge_warnings]);
        return body.register_id === 100 && !body.acknowledge_warnings
          ? belowPrevious()
          : HttpResponse.json({ id: body.register_id }, { status: 201 });
      }),
    );
    const user = userEvent.setup();
    await open();
    await user.type(fields()[0]!, '10');
    await user.type(fields()[1]!, '20');
    await user.click(saveButton());

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Wert ist kleiner als der vorherige.',
    );
    await user.click(confirmButton());
    await waitFor(() =>
      expect(screen.getByTestId('record-success')).toHaveTextContent('2 Stände gespeichert'),
    );
    expect(posted).toEqual([
      [100, false],
      [101, false],
      [100, true],
    ]);
  });

  it.each([
    ['online', () => HttpResponse.json({ id: 1 }, { status: 201 })],
    ['offline', () => HttpResponse.error()],
  ])('lädt nach dem Speichern die Übersicht neu (%s)', async (_name, answer) => {
    globalThis.indexedDB = new IDBFactory();
    resetOfflineDbForTests();
    _mockListEndpoints([TWO_REGISTERS]);
    server.use(http.post('/api/v1/readings', answer));
    const refresh = vi.spyOn(overviewStore, 'refreshOverview').mockResolvedValue();
    try {
      const user = userEvent.setup();
      await open();
      await user.type(fields()[0]!, '10');
      await user.click(saveButton());
      await screen.findByTestId('record-success');
      expect(refresh).toHaveBeenCalledTimes(1);
    } finally {
      refresh.mockRestore();
    }
  });

  it('behält ein nicht bestätigtes Register im Formular', async () => {
    _mockListEndpoints([TWO_REGISTERS]);
    const posts = vi.fn(belowPrevious);
    server.use(http.post('/api/v1/readings', posts));
    const user = userEvent.setup();
    await open();
    await user.type(fields()[0]!, '10');
    await user.click(saveButton());

    await user.click(await screen.findByRole('button', { name: 'Korrigieren' }));
    expect(screen.getByTestId('record-held')).toHaveTextContent('Noch nicht gespeichert: Bezug HT');
    expect(screen.queryByTestId('record-success')).not.toBeInTheDocument();
    expect(fields()[0]).toHaveValue('10');
    expect(posts).toHaveBeenCalledTimes(1);
  });

  it('getippter Wert übersteht das Nachladen nach der Synchronisation', async () => {
    let loads = 0;
    server.use(
      http.get('/api/v1/measuring-points', () => HttpResponse.json([TWO_REGISTERS])),
      http.get('/api/v1/measuring-points/:id/state', () => {
        loads += 1;
        return HttpResponse.json([]);
      }),
    );
    const user = userEvent.setup();
    await open();
    await user.type(fields()[0]!, '10');
    const before = loads;
    act(() => void window.dispatchEvent(new Event(SYNCED_EVENT)));
    await waitFor(() => expect(loads).toBeGreaterThan(before));
    expect(fields()[0]).toHaveValue('10');
  });

  it('am nächsten Tag ist die Eingabe im offenen Tab verworfen', async () => {
    _mockListEndpoints([TWO_REGISTERS]);
    const user = userEvent.setup();
    await open();
    chooseDate();
    await user.type(fields()[0]!, '10');
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
    vi.useFakeTimers({ toFake: ['Date'], now: tomorrow });
    try {
      fireEvent(document, new Event('visibilitychange'));
      expect(fields()[0]).toHaveValue('');
      expectNow();
    } finally {
      vi.useRealTimers();
    }
  });

  it('ein anderer Benutzer bekommt die Eingaben nicht, auch nicht in seinen Entwurf', async () => {
    _mockListEndpoints([TWO_REGISTERS]);
    const user = userEvent.setup();
    const view = await open();
    await user.type(fields()[0]!, '10');
    authState.id = 2;
    try {
      view.rerender(<RecordPage />);
      await waitFor(() => expect(fields()[0]).toHaveValue(''));
      expect(sessionStorage.getItem('app.record.2')).toBeNull();
      expect(sessionStorage.getItem('app.record.1')).toContain('"10"');
    } finally {
      authState.id = 1;
    }
  });

  it('jede Messstelle behält ihre eigenen Eingaben', async () => {
    _mockListEndpoints([
      _mp({ id: 1, name: 'Strom' }),
      { ...TWO_REGISTERS, id: 2, name: 'Scheune' },
    ]);
    const user = userEvent.setup();
    renderWithRouter(<RecordPage />);
    await screen.findByText('Bezug');
    await user.type(fields()[0]!, '7');
    await user.click(screen.getByRole('button', { name: 'Strom' }));
    await user.click(await screen.findByRole('button', { name: 'Scheune' }));
    expect(fields()[0]).toHaveValue('');
    await user.click(screen.getByRole('button', { name: 'Scheune' }));
    await user.click(await screen.findByRole('button', { name: 'Strom' }));
    expect(fields()[0]).toHaveValue('7');
  });

  /** Hält jeden POST an, bis `answer` ihn beantwortet. */
  function holdPosts() {
    const bodies: { register_id: number; reading_at: string }[] = [];
    const waiting: ((response: Response) => void)[] = [];
    server.use(
      http.post('/api/v1/readings', async ({ request }) => {
        bodies.push((await request.json()) as { register_id: number; reading_at: string });
        return new Promise<Response>((resolve) => waiting.push(resolve));
      }),
    );
    const answer = (response: Response) => waiting.shift()?.(response);
    return { bodies, answer };
  }
  const created = () => HttpResponse.json({ id: 1 }, { status: 201 });

  it('verlassen und wieder öffnen während des Sendens: gesperrt, ein POST, Feld danach leer', async () => {
    _mockListEndpoints([TWO_REGISTERS]);
    const { bodies, answer } = holdPosts();
    const user = userEvent.setup();
    const first = await open();
    await user.type(fields()[0]!, '10');
    await user.click(saveButton());
    await waitFor(() => expect(bodies).toHaveLength(1));
    first.unmount();

    await open();
    expect(fields()[0]).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Speichere…' })).toBeDisabled();

    answer(created());
    expect(await screen.findByTestId('record-success')).toHaveTextContent('1 Stand gespeichert.');
    expect(fields()[0]).toHaveValue('');
    expect(fields()[0]).toBeEnabled();
    await user.type(fields()[1]!, '20');
    expect(readDraft(1, 1, todayIso())?.values).toEqual({ 101: '20' });
    expect(bodies).toHaveLength(1);
  });

  it('neu geladen während des Sendens: der zweite POST trägt denselben Zeitpunkt', async () => {
    _mockListEndpoints([TWO_REGISTERS]);
    const { bodies } = holdPosts();
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-07-10T12:00:00') });
    try {
      const user = userEvent.setup();
      const first = await open();
      await user.type(fields()[0]!, '10');
      await user.click(saveButton());
      await waitFor(() => expect(bodies).toHaveLength(1));
      first.unmount();
      resetRecordFormsForTests(); // wie ein Neuladen

      vi.setSystemTime(new Date('2026-07-10T12:05:00'));
      await open();
      expect(fields()[0]).toHaveValue('10');
      await user.click(saveButton());
      await waitFor(() => expect(bodies).toHaveLength(2));
      expect(bodies[1]?.reading_at).toBe(bodies[0]?.reading_at);
    } finally {
      vi.useRealTimers();
    }
  });

  it('nach einer Ablehnung gilt für das übrige Register wieder „jetzt"', async () => {
    _mockListEndpoints([TWO_REGISTERS]);
    const { bodies, answer } = holdPosts();
    const user = userEvent.setup();
    await open();
    await user.type(fields()[0]!, '10');
    await user.click(saveButton());
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(readDraft(1, 1, todayIso())?.time.kind).toBe('at');

    answer(HttpResponse.json({ title: 'Abgelehnt', status: 409 }, { status: 409 }));
    await screen.findByTestId('record-error');
    expect(readDraft(1, 1, todayIso())).toMatchObject({
      values: { 100: '10' },
      time: { kind: 'now' },
    });
  });

  it('Meldung erscheint bei ihrer Messstelle, nicht bei der inzwischen gewählten', async () => {
    _mockListEndpoints([
      _mp({ id: 1, name: 'Strom' }),
      { ...TWO_REGISTERS, id: 2, name: 'Scheune' },
    ]);
    const { bodies, answer } = holdPosts();
    const user = userEvent.setup();
    renderWithRouter(<RecordPage />);
    await screen.findByText('Bezug');
    await user.type(fields()[0]!, '7');
    await user.click(saveButton());
    await waitFor(() => expect(bodies).toHaveLength(1));
    await user.click(screen.getByRole('button', { name: 'Strom' }));
    await user.click(await screen.findByRole('button', { name: 'Scheune' }));
    answer(HttpResponse.json({ title: 'Abgelehnt', status: 409 }, { status: 409 }));
    await waitFor(() => expect(readDraft(1, 1, todayIso())?.time.kind).toBe('now'));
    expect(screen.queryByTestId('record-error')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Scheune' }));
    await user.click(await screen.findByRole('button', { name: 'Strom' }));
    expect(screen.getByTestId('record-error')).toHaveTextContent('Abgelehnt');
    expect(fields()[0]).toHaveValue('7');
  });

  it('unbeobachtet beendetes Speichern: ein Wert um 18 Uhr geht mit 18 Uhr hinaus', async () => {
    _mockListEndpoints([TWO_REGISTERS]);
    const { bodies, answer } = holdPosts();
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-07-10T08:00:00') });
    try {
      const user = userEvent.setup();
      const first = await open();
      await user.type(fields()[0]!, '10');
      await user.click(saveButton());
      await waitFor(() => expect(bodies).toHaveLength(1));
      first.unmount();
      answer(created());
      await waitFor(() => expect(sessionStorage.getItem('app.record.1')).toBeNull());

      vi.setSystemTime(new Date('2026-07-10T18:00:00'));
      await open();
      expect(await screen.findByTestId('record-success')).toHaveTextContent('1 Stand gespeichert.');
      await user.type(fields()[1]!, '20');
      await user.click(saveButton());
      await waitFor(() => expect(bodies).toHaveLength(2));
      expect(bodies[1]?.reading_at).toBe(new Date('2026-07-10T18:00:00').toISOString());
    } finally {
      vi.useRealTimers();
    }
  });

  it('unbeobachtet beendetes Speichern: „Historischer Monatswert" gilt danach nicht weiter', async () => {
    _mockListEndpoints([TWO_REGISTERS]);
    const { bodies, answer } = holdPosts();
    const user = userEvent.setup();
    const first = await open();
    openRow('Zeitpunkt');
    await user.click(screen.getByRole('button', { name: 'Monatsende' }));
    await user.type(fields()[0]!, '10');
    await user.click(saveButton());
    await waitFor(() => expect(bodies).toHaveLength(1));
    first.unmount();
    answer(created());
    await waitFor(() => expect(sessionStorage.getItem('app.record.1')).toBeNull());

    await open();
    expect(await screen.findByTestId('record-success')).toBeInTheDocument();
    expectNow();
  });

  it('unbeobachtet gescheitert: Meldung, Foto und selbst gewählter Zeitpunkt bleiben', async () => {
    _mockListEndpoints([TWO_REGISTERS]);
    const { bodies, answer } = holdPosts();
    const user = userEvent.setup();
    const first = await open();
    chooseDate('2026-07-01T09:30');
    await user.type(fields()[0]!, '10');
    openRow('Foto');
    await user.upload(
      screen.getByTestId('record-photo-gallery-input'),
      new File(['x'], 'z.jpg', { type: 'image/jpeg' }),
    );
    await user.click(saveButton());
    await waitFor(() => expect(bodies).toHaveLength(1));
    first.unmount();
    answer(HttpResponse.json({ title: 'Abgelehnt', status: 409 }, { status: 409 }));
    await open();

    expect(await screen.findByTestId('record-error')).toHaveTextContent('Abgelehnt');
    expect(fields()[0]).toHaveValue('10');
    openRow('Foto');
    expect(screen.getByAltText('Vorschau')).toBeInTheDocument();
    openRow('Zeitpunkt');
    expect(screen.getByLabelText(/Ablesedatum/)).toHaveValue('2026-07-01T09:30');
  });

  it('offline bestätigt, Server wieder da: dessen eigene Warnung wird noch einmal gefragt', async () => {
    globalThis.indexedDB = new IDBFactory();
    resetOfflineDbForTests();
    const acknowledged: boolean[] = [];
    server.use(
      http.get('/api/v1/measuring-points', () => HttpResponse.json([TWO_REGISTERS])),
      http.get('/api/v1/measuring-points/:id/state', () =>
        HttpResponse.json([
          {
            register_id: 100,
            last_reading_at: null,
            last_reading_value: '100',
            current_value: '100',
          },
        ]),
      ),
      http.post('/api/v1/readings', async ({ request }) => {
        const body = (await request.json()) as { acknowledge_warnings: boolean };
        acknowledged.push(body.acknowledge_warnings);
        if (acknowledged.length === 1) return HttpResponse.error();
        return body.acknowledge_warnings ? created() : belowPrevious();
      }),
    );
    const user = userEvent.setup();
    await open();
    await waitFor(() => expect(fields()[0]).toHaveAccessibleDescription(/100 kWh/));
    await user.type(fields()[0]!, '10');
    await user.click(saveButton());

    const offline = await screen.findByText(/unter dem letzten bekannten Stand \(100 kWh\)/);
    expect(offline).toHaveTextContent(/nur offline gespeichert/);
    await user.click(confirmButton());

    const online = await screen.findByText('Wert ist kleiner als der vorherige.');
    expect(online).not.toHaveTextContent(/offline/);
    await user.click(confirmButton());
    await screen.findByTestId('record-success');
    expect(acknowledged).toEqual([false, false, true]);
  });

  it('erste Eingabe nach Mitternacht verwirft gestrige Werte und übersteht den Tabwechsel', async () => {
    _mockListEndpoints([TWO_REGISTERS]);
    const user = userEvent.setup();
    await open();
    chooseDate();
    await user.type(fields()[0]!, '10');
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 24 * 60 * 60 * 1000 });
    try {
      await user.type(fields()[1]!, '20');
      expect(fields()[0]).toHaveValue('');
      expectNow();
      fireEvent(document, new Event('visibilitychange'));
      expect(fields()[1]).toHaveValue('20');
      expect(readDraft(1, 1, todayIso())?.values).toEqual({ 101: '20' });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('RecordPage — Rückgängig', () => {
  const OLD = '2026-07-01T10:00:00Z';
  const stateOf = (value: string) => ({
    register_id: 100,
    physical_meter_id: 10,
    obis_code: '1.8.0',
    label: 'Bezug',
    unit: 'kWh',
    is_active: true,
    accepts_deliveries: false,
    last_reading_at: OLD,
    last_reading_value: value,
    current_value: value,
    refilled_since: '0',
  });

  function mockServer() {
    let value = '100';
    _mockListEndpoints([_mp()]);
    server.use(
      http.get('/api/v1/measuring-points/:id/state', () => HttpResponse.json([stateOf(value)])),
      http.post('/api/v1/readings', () => {
        value = '150';
        return HttpResponse.json({ id: 7 }, { status: 201 });
      }),
      http.delete('/api/v1/readings/:id', () => {
        value = '100';
        return new HttpResponse(null, { status: 204 });
      }),
    );
  }

  const field = () => screen.getByRole('textbox', { name: /^Bezug / });

  async function saveValue(user: ReturnType<typeof userEvent.setup>, value: string) {
    await user.type(field(), value);
    await user.click(screen.getByRole('button', { name: 'Speichern' }));
  }

  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    resetOfflineDbForTests();
    authState.id = 1;
  });

  it('meldet den Erfolg einmal und stellt den alten Stand wieder her', async () => {
    mockServer();
    const user = userEvent.setup();
    renderWithRouter(<RecordPage />);
    await waitFor(() => expect(field()).toHaveAccessibleDescription(/100 kWh/));
    await saveValue(user, '150');
    await waitFor(() => expect(field()).toHaveAccessibleDescription(/150 kWh/));
    expect(screen.getAllByText('1 Stand gespeichert.')).toHaveLength(1);
    expect(screen.getByTestId('undo-notice')).toHaveTextContent('1 Stand gespeichert.');

    await user.click(screen.getByRole('button', { name: 'Speichern' }));
    expect(screen.getByTestId('record-error')).toHaveTextContent('mindestens einen Wert');
    expect(screen.getByTestId('record-success')).toHaveTextContent('1 Stand gespeichert.');

    await user.click(screen.getByRole('button', { name: 'Rückgängig' }));
    expect(await screen.findByText('Rückgängig gemacht.')).toBeInTheDocument();
    await waitFor(() => expect(field()).toHaveAccessibleDescription(/100 kWh/));
    expect(field()).toHaveValue('');
    expect(screen.queryByText(/gespeichert/)).not.toBeInTheDocument();
  });

  it('zweites Speichern ersetzt die Meldung, ein Fehlschlag bleibt', async () => {
    mockServer();
    const user = userEvent.setup();
    renderWithRouter(<RecordPage />);
    await screen.findByText('Bezug');
    server.use(http.delete('/api/v1/readings/:id', () => HttpResponse.error()));
    await saveValue(user, '150');
    await user.click(await screen.findByRole('button', { name: 'Rückgängig' }));
    await screen.findByText(/ließ sich nicht löschen/);

    await saveValue(user, '160');
    expect(await screen.findByRole('button', { name: 'Rückgängig' })).toBeEnabled();
    expect(screen.getByText(/ließ sich nicht löschen/)).toBeInTheDocument();
    expect(screen.getAllByTestId('undo-notice')).toHaveLength(2);
  });

  it('DELETE scheitert, während das neue Speichern noch läuft: beide Meldungen', async () => {
    const answer = holdDelete();
    let finish = () => {};
    const posting = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const user = userEvent.setup();
    renderWithRouter(<RecordPage />);
    await screen.findByText('Bezug');
    await saveValue(user, '510');
    await user.click(await screen.findByRole('button', { name: 'Rückgängig' }));
    server.use(
      http.post('/api/v1/readings', async () => {
        await posting;
        return HttpResponse.json({ id: 8 }, { status: 201 });
      }),
    );
    await saveValue(user, '150');
    answer(HttpResponse.json({ title: 'x', status: 403 }, { status: 403 }));
    await screen.findByText(/ließ sich nicht löschen/);
    finish();

    expect(await screen.findByRole('button', { name: 'Rückgängig' })).toBeEnabled();
    expect(screen.getByText(/ließ sich nicht löschen/)).toBeInTheDocument();
    expect(screen.getAllByTestId('undo-notice')).toHaveLength(2);
  });

  it('der leere Meldungsbereich liegt außerhalb der Abstände der Seite', async () => {
    mockServer();
    const { container } = renderWithRouter(<RecordPage />);
    await screen.findByText('Bezug');
    const region = container.querySelector('[aria-atomic="false"]');
    expect(region).toBeEmptyDOMElement();
    expect(region?.parentElement).not.toHaveClass('space-y-5');
  });

  it('nach einem Benutzerwechsel ist die Meldung weg', async () => {
    mockServer();
    const user = userEvent.setup();
    const view = renderWithRouter(<RecordPage />);
    await screen.findByText('Bezug');
    await saveValue(user, '150');
    await screen.findByTestId('undo-notice');
    authState.id = 2;
    try {
      view.rerender(<RecordPage />);
      expect(screen.queryByTestId('undo-notice')).not.toBeInTheDocument();
    } finally {
      authState.id = 1;
    }
  });

  /** Das erste DELETE hängt, bis `answer` kommt; Fotos lassen sich nicht hochladen. */
  function holdDelete() {
    let answer = (_: Response) => {};
    const response = new Promise<Response>((resolve) => {
      answer = resolve;
    });
    mockServer();
    server.use(
      http.delete('/api/v1/readings/:id', () => response),
      http.post('/api/v1/readings/:id/photos', () =>
        HttpResponse.json({ title: 'Zu groß', status: 413 }, { status: 413 }),
      ),
    );
    return (value: Response) => answer(value);
  }

  /** Speichern, „Rückgängig“, sofort der richtige Wert samt Foto. */
  async function saveUndoSave() {
    const user = userEvent.setup();
    renderWithRouter(<RecordPage />);
    await screen.findByText('Bezug');
    await saveValue(user, '510');
    await user.click(await screen.findByRole('button', { name: 'Rückgängig' }));
    openRow('Foto');
    await user.upload(
      screen.getByTestId('record-photo-gallery-input'),
      new File(['x'], 'z.jpg', { type: 'image/jpeg' }),
    );
    await saveValue(user, '150');
    await screen.findByTestId('record-photo-warning');
    return user;
  }

  it('späterer Fehlschlag erscheint neben der neuen Meldung und bleibt bis zum Schließen', async () => {
    const answer = holdDelete();
    const user = await saveUndoSave();
    answer(HttpResponse.json({ title: 'x', status: 403 }, { status: 403 }));
    const failure = await screen.findByText(/Der Stand ließ sich nicht löschen/);
    expect(screen.getAllByText('Strom Hauptzähler', { selector: 'p' })).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Rückgängig' })).toBeEnabled();

    await saveValue(user, '160');
    await waitFor(() => expect(field()).toHaveValue(''));
    expect(failure).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Hinweis schließen' }));
    expect(screen.queryByText(/ließ sich nicht löschen/)).not.toBeInTheDocument();
  });

  it('späterer Erfolg lädt neu und lässt den Foto-Hinweis des neuen Speicherns stehen', async () => {
    const answer = holdDelete();
    await saveUndoSave();
    const refresh = vi.spyOn(overviewStore, 'refreshOverview').mockResolvedValue();
    answer(new HttpResponse(null, { status: 204 }));
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId('record-photo-warning')).toHaveTextContent(/Zu groß/);
    expect(screen.queryByText('Rückgängig gemacht.')).not.toBeInTheDocument();
    expect(screen.getAllByTestId('undo-notice')).toHaveLength(1);
    refresh.mockRestore();
  });

  it('nach einem Benutzerwechsel erscheint auch der späte Fehlschlag nicht', async () => {
    const answer = holdDelete();
    const user = userEvent.setup();
    const view = renderWithRouter(<RecordPage />);
    await screen.findByText('Bezug');
    await saveValue(user, '150');
    await user.click(await screen.findByRole('button', { name: 'Rückgängig' }));
    authState.id = 2;
    try {
      view.rerender(<RecordPage />);
      endSavesOfOthers(2); // so ruft es der AuthProvider
      answer(HttpResponse.json({ title: 'x', status: 403 }, { status: 403 }));
      await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
      expect(screen.queryByTestId('undo-notice')).not.toBeInTheDocument();
    } finally {
      authState.id = 1;
    }
  });
});
