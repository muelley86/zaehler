/**
 * Smoke-Tests für die MP-Detail-Page nach der Stammdaten-Konsolidierung.
 *
 * Wir prüfen:
 *  - Stammdaten-Card öffnet Edit-Form via "Bearbeiten"-Knopf.
 *  - Physische-Zähler-Card listet aktive Zähler mit "aktiv"-Badge und
 *    bietet 'Zähler tauschen' an (öffnet Sheet).
 *  - Pro Register mit accepts_deliveries=true erscheint ein
 *    'Befüllungen'-Trigger.
 *  - Heizungs-MPs zeigen einen extra 'Bearbeiten'-Knopf in der
 *    Register-Section (HeatingRegisterEditor); Strom nicht.
 *
 * Mocking-Notizen:
 * - vi.mock('react-router', ...) muss STABILE Referenzen zurückgeben
 *   (kein vi.fn() in der Factory) — sonst sieht React bei jedem Render
 *   neue navigate-Identity, useEffect mit [navigate] als Dep läuft endlos.
 * - LocationMapSheet (Leaflet) und QrCodeCard / MpAccessCard sind als
 *   no-op gemockt — nicht Test-Subjekt hier; QrCodeCard/MpAccessCard
 *   machen eigene API-Calls, die wir nicht abdecken müssen.
 * - vite.config.ts pool='threads' verhindert Worker-Crash unter Node 24
 *   mit Tinypool 1.1 (forks-Pool).
 */

import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';

import { answerDialog } from '@/tests/dialogs';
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

const { stableNavigate } = vi.hoisted(() => ({ stableNavigate: vi.fn() }));

vi.mock('react-router', async () => {
  const actual = await vi.importActual<typeof import('react-router')>('react-router');
  // STABILE Referenzen für useParams/useNavigate, sonst sieht React bei
  // jedem Render eine neue navigate-Identity und der useEffect mit
  // [mpId, navigate, tick] läuft endlos. Dependency-Stable-Mocks sind
  // hier kritisch.
  const stableParams = { id: '1' };
  return {
    ...actual,
    useParams: () => stableParams,
    useNavigate: () => stableNavigate,
  };
});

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

// Die Picker-Buttons bleiben disabled, bis die Master-Liste geladen ist —
// ein Klick davor ist ein No-op. Deshalb erst auf "enabled" warten.
async function _clickWhenEnabled(name: string | RegExp) {
  const button = await screen.findByRole('button', { name });
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
}

/** Wählt im durchsuchbaren Zuordnungs-Dropdown (Feld ``label``, noch leer) die Option. */
async function _pickOption(label: string, option: string) {
  fireEvent.click(await screen.findByRole('button', { name: `${label} — bitte wählen —` }));
  fireEvent.click(await screen.findByRole('button', { name: option }));
}

function _mockMp(mp: MeasuringPointRead) {
  server.use(
    http.get('/api/v1/measuring-points/1', () => HttpResponse.json(mp)),
    http.get('/api/v1/measuring-points/1/consumption', () => HttpResponse.json([])),
    http.get('/api/v1/measuring-points/1/state', () => HttpResponse.json([])),
    http.get('/api/v1/measuring-points/1/users', () => HttpResponse.json([])),
    http.get('/api/v1/measuring-points/1/notes', () => HttpResponse.json([])),
    http.get('/api/v1/locations', () => HttpResponse.json([])),
    http.get('/api/v1/qr-tokens', () => HttpResponse.json([])),
  );
}

const _strom: MeasuringPointRead = {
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

const _heizung: MeasuringPointRead = {
  id: 1,
  name: 'Heizöl Heizung',
  type: 'heating',
  heating_source: 'oil',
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
  tank_capacity: '5000.0',
  physical_meters: [
    {
      id: 20,
      serial_number: 'OIL-1',
      installed_at: '2024-06-01',
      removed_at: null,
      transformer_factor: null,
      registers: [
        {
          id: 200,
          obis_code: 'h-1',
          label: 'Tankstand',
          unit: 'L',
          ..._baseRegister,
          accepts_deliveries: true,
        },
      ],
    },
  ],
};

const _fernwaerme: MeasuringPointRead = {
  ..._heizung,
  name: 'Fernwärme Anschluss',
  heating_source: 'district_heat',
  tank_capacity: null,
  physical_meters: [
    {
      id: 20,
      serial_number: 'FW-1',
      installed_at: '2024-06-01',
      removed_at: null,
      transformer_factor: null,
      registers: [
        { id: 200, obis_code: 'heat.0', label: 'Wärmemengenzähler', unit: 'kWh', ..._baseRegister },
      ],
    },
  ],
};

// --- Tests ----------------------------------------------------------------

afterEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
});

describe('MeasuringPointDetailPage Stammdaten-Card', () => {
  it('rendert die Stammdaten-Card mit "Bearbeiten"-Knopf', async () => {
    _mockMp(_strom);
    renderWithRouter(<MeasuringPointDetailPage />, {
      initialEntries: ['/admin/messstellen/1'],
    });
    expect(await screen.findByText(/Stammdaten/i)).toBeInTheDocument();
    const editButtons = await screen.findAllByRole('button', { name: /^Bearbeiten$/ });
    expect(editButtons.length).toBeGreaterThanOrEqual(1);
  });

  it('zeigt neben dem Standort auch den Hauptstandort', async () => {
    _mockMp({
      ..._strom,
      location_id: 5,
      location_name: 'Keller',
      main_location_id: 2,
      main_location_name: 'Hof',
    });
    renderWithRouter(<MeasuringPointDetailPage />, {
      initialEntries: ['/admin/messstellen/1'],
    });
    expect(await screen.findByText('Hauptstandort')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Hof' })).toHaveAttribute(
      'href',
      '/admin/hauptstandorte',
    );
    expect(screen.getByRole('link', { name: 'Keller' })).toBeInTheDocument();
  });

  it('zeigt „—" als Hauptstandort, wenn keiner zugeordnet ist', async () => {
    _mockMp(_strom);
    renderWithRouter(<MeasuringPointDetailPage />, {
      initialEntries: ['/admin/messstellen/1'],
    });
    const label = await screen.findByText('Hauptstandort');
    expect(label.nextElementSibling).toHaveTextContent('—');
  });

  it('öffnet das Edit-Formular bei Klick auf "Bearbeiten"', async () => {
    _mockMp(_strom);
    renderWithRouter(<MeasuringPointDetailPage />, {
      initialEntries: ['/admin/messstellen/1'],
    });
    // Bei Strom sind zwei "Bearbeiten"-Knöpfe da; der erste ist der von
    // der Stammdaten-Card (DOM-Order).
    const editButtons = await screen.findAllByRole('button', { name: /^Bearbeiten$/ });
    fireEvent.click(editButtons[0]!);
    // Standort-Select + Speichern + Abbrechen erscheinen im Edit-Modus.
    expect(await screen.findByLabelText(/Standort/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Speichern/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Abbrechen/i })).toBeInTheDocument();
    // Wandlerfaktor erscheint nur bei Strom.
    expect(screen.getByLabelText(/Wandlerfaktor/i)).toBeInTheDocument();
  });

  it('bietet im Edit-Formular „Neuer Standort" neben der Standort-Auswahl an', async () => {
    _mockMp(_strom);
    renderWithRouter(<MeasuringPointDetailPage />, {
      initialEntries: ['/admin/messstellen/1'],
    });
    const editButtons = await screen.findAllByRole('button', { name: /^Bearbeiten$/ });
    fireEvent.click(editButtons[0]!);

    expect(screen.getByRole('button', { name: 'Neuer Standort' })).toBeInTheDocument();
  });

  it('zeigt Tankvolumen im Edit-Formular bei Heizöl', async () => {
    _mockMp(_heizung);
    renderWithRouter(<MeasuringPointDetailPage />, {
      initialEntries: ['/admin/messstellen/1'],
    });
    const editButtons = await screen.findAllByRole('button', { name: /^Bearbeiten$/ });
    fireEvent.click(editButtons[0]!);
    expect(await screen.findByLabelText(/Tankvolumen/i)).toBeInTheDocument();
  });

  it('blendet Tankvolumen im Edit-Formular bei Fernwärme aus', async () => {
    _mockMp(_fernwaerme);
    renderWithRouter(<MeasuringPointDetailPage />, {
      initialEntries: ['/admin/messstellen/1'],
    });
    const editButtons = await screen.findAllByRole('button', { name: /^Bearbeiten$/ });
    fireEvent.click(editButtons[0]!);
    // Edit-Modus offen (Standort-Select da), aber kein Tankvolumen-Feld.
    expect(await screen.findByLabelText(/Standort/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Tankvolumen/i)).not.toBeInTheDocument();
  });
});

describe('MeasuringPointDetailPage Physische Zähler', () => {
  it('listet den aktiven Zähler mit "aktiv"-Badge', async () => {
    _mockMp(_strom);
    renderWithRouter(<MeasuringPointDetailPage />, {
      initialEntries: ['/admin/messstellen/1'],
    });
    // SN-1 erscheint in der Physische-Zähler-Card UND in der Register-Tabelle.
    const sns = await screen.findAllByText(/SN SN-1/);
    expect(sns.length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/^aktiv$/i)).toBeInTheDocument();
  });

  it('zeigt "Zähler tauschen" wenn ein aktiver Zähler existiert', async () => {
    _mockMp(_strom);
    renderWithRouter(<MeasuringPointDetailPage />, {
      initialEntries: ['/admin/messstellen/1'],
    });
    expect(await screen.findByRole('button', { name: /Zähler tauschen/i })).toBeInTheDocument();
  });

  it('öffnet das Tausch-Sheet bei Klick auf "Zähler tauschen"', async () => {
    _mockMp(_strom);
    renderWithRouter(<MeasuringPointDetailPage />, {
      initialEntries: ['/admin/messstellen/1'],
    });
    fireEvent.click(await screen.findByRole('button', { name: /Zähler tauschen/i }));
    expect(await screen.findByRole('button', { name: /Tausch durchführen/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/Neue Seriennummer/i)).toBeInTheDocument();
  });

  it('übernimmt beim Tausch den Wandlerfaktor des alten Zählers (vorbelegt)', async () => {
    const mitWandler = {
      ..._strom,
      transformer_factor: 80,
      physical_meters: _strom.physical_meters.map((m) => ({ ...m, transformer_factor: 80 })),
    };
    _mockMp(mitWandler);
    let postBody: unknown = null;
    server.use(
      http.post('/api/v1/measuring-points/1/replace-meter', async ({ request }) => {
        postBody = await request.json();
        return HttpResponse.json(mitWandler);
      }),
    );
    renderWithRouter(<MeasuringPointDetailPage />, {
      initialEntries: ['/admin/messstellen/1'],
    });
    fireEvent.click(await screen.findByRole('button', { name: /Zähler tauschen/i }));
    const faktor = await screen.findByLabelText(/Wandlerfaktor neuer Zähler/i);
    expect(faktor).toHaveValue('80');
    fireEvent.change(screen.getByLabelText(/Neue Seriennummer/i), { target: { value: 'SN-2' } });
    fireEvent.change(screen.getAllByLabelText('1.8.0')[0]!, { target: { value: '1234' } });
    fireEvent.click(screen.getByRole('button', { name: /Tausch durchführen/i }));
    await waitFor(() => expect(postBody).not.toBeNull());
    expect(postBody).toMatchObject({ new_serial_number: 'SN-2', new_transformer_factor: 80 });
  });

  it('fragt nach dem Umschalten auf Doppeltarif die Register des neuen Zählers ab', async () => {
    _mockMp({ ..._strom, has_dual_tariff: true });
    let postBody: unknown = null;
    server.use(
      http.post('/api/v1/measuring-points/1/replace-meter', async ({ request }) => {
        postBody = await request.json();
        return HttpResponse.json(_strom);
      }),
    );
    renderWithRouter(<MeasuringPointDetailPage />, {
      initialEntries: ['/admin/messstellen/1'],
    });
    fireEvent.click(await screen.findByRole('button', { name: /Zähler tauschen/i }));
    fireEvent.change(await screen.findByLabelText(/Neue Seriennummer/i), {
      target: { value: 'SN-2' },
    });
    fireEvent.change(screen.getByLabelText('1.8.0'), { target: { value: '5000' } });
    fireEvent.change(screen.getByLabelText('1.8.1'), { target: { value: '1000' } });
    fireEvent.change(screen.getByLabelText('1.8.2'), { target: { value: '500' } });
    fireEvent.click(screen.getByRole('button', { name: /Tausch durchführen/i }));
    await waitFor(() => expect(postBody).not.toBeNull());
    expect(postBody).toMatchObject({
      final_readings: { '1.8.0': '5000' },
      initial_readings: { '1.8.1': '1000', '1.8.2': '500' },
    });
  });

  it('zeigt Ein- und Ausbau im deutschen Datumsformat', async () => {
    _mockMp(_strom);
    renderWithRouter(<MeasuringPointDetailPage />, {
      initialEntries: ['/admin/messstellen/1'],
    });
    expect(await screen.findByText(/15\.01\.2025 – aktiv/)).toBeInTheDocument();
  });

  it('zeigt eine Endstand-Warnung und tauscht erst nach Bestätigung', async () => {
    _mockMp(_strom);
    const bodies: Record<string, unknown>[] = [];
    server.use(
      http.post('/api/v1/measuring-points/1/replace-meter', async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        bodies.push(body);
        if (body['acknowledge_warnings'] === true) return HttpResponse.json(_strom);
        return HttpResponse.json(
          {
            type: 'about:blank',
            title: 'Endstand passt nicht zu den Erfassungen',
            status: 400,
            detail: 'Vorheriger Stand: 5000',
            acknowledge_field: 'acknowledge_warnings',
          },
          { status: 400 },
        );
      }),
    );
    renderWithRouter(<MeasuringPointDetailPage />, {
      initialEntries: ['/admin/messstellen/1'],
    });
    fireEvent.click(await screen.findByRole('button', { name: /Zähler tauschen/i }));
    fireEvent.change(await screen.findByLabelText(/Neue Seriennummer/i), {
      target: { value: 'SN-2' },
    });
    fireEvent.change(screen.getAllByLabelText('1.8.0')[0]!, { target: { value: '12' } });

    const submit = () => screen.getByRole('button', { name: /Tausch durchführen/i });
    fireEvent.click(submit());
    expect(await screen.findByText('Vorheriger Stand: 5000')).toBeInTheDocument();
    await answerDialog('Trotzdem tauschen?', 'Abbrechen');
    await waitFor(() => expect(submit()).toBeEnabled());
    expect(bodies).toHaveLength(1);

    fireEvent.click(submit());
    await answerDialog('Trotzdem tauschen?', 'Trotzdem tauschen');
    await waitFor(() => expect(bodies).toHaveLength(3));
    expect(bodies[2]).toMatchObject({ acknowledge_warnings: true, new_serial_number: 'SN-2' });
  });

  it('sendet beim Bearbeiten eines Zählers nur geänderte Datumsangaben', async () => {
    _mockMp(_strom);
    let patchBody: unknown = null;
    server.use(
      http.patch('/api/v1/physical-meters/10', async ({ request }) => {
        patchBody = await request.json();
        return HttpResponse.json({});
      }),
    );
    renderWithRouter(<MeasuringPointDetailPage />, {
      initialEntries: ['/admin/messstellen/1'],
    });
    await screen.findByText('Hauptzähler Strom');
    fireEvent.click((await screen.findAllByRole('button', { name: /^Bearbeiten$/ }))[1]!);
    fireEvent.change(await screen.findByLabelText(/Seriennummer/i), { target: { value: 'SN-9' } });
    fireEvent.click(screen.getByRole('button', { name: /^Speichern$/ }));
    await waitFor(() => expect(patchBody).not.toBeNull());
    expect(patchBody).toMatchObject({ serial_number: 'SN-9' });
    expect(patchBody).not.toHaveProperty('installed_at');
    expect(patchBody).not.toHaveProperty('removed_at');
  });

  it('entfernt den Wandlerfaktor eines Zählers per PATCH, wenn das Feld geleert wird', async () => {
    _mockMp({
      ..._strom,
      physical_meters: _strom.physical_meters.map((m) => ({ ...m, transformer_factor: 40 })),
    });
    let patchBody: unknown = null;
    server.use(
      http.patch('/api/v1/physical-meters/10', async ({ request }) => {
        patchBody = await request.json();
        return HttpResponse.json({});
      }),
    );
    renderWithRouter(<MeasuringPointDetailPage />, {
      initialEntries: ['/admin/messstellen/1'],
    });
    expect(await screen.findByText(/Wandler ×40/)).toBeInTheDocument();
    // Reihenfolge der Bearbeiten-Knöpfe: Stammdaten, dann Zähler.
    fireEvent.click((await screen.findAllByRole('button', { name: /^Bearbeiten$/ }))[1]!);
    const faktor = await screen.findByLabelText(/Wandlerfaktor \(leer = kein Wandler\)/i);
    expect(faktor).toHaveValue('40');
    fireEvent.change(faktor, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /^Speichern$/ }));
    await waitFor(() => expect(patchBody).not.toBeNull());
    expect(patchBody).toMatchObject({ clear_transformer_factor: true });
  });
});

describe('MeasuringPointDetailPage Register-Section', () => {
  it('zeigt einen "Befüllungen"-Knopf für Register mit accepts_deliveries', async () => {
    _mockMp(_heizung);
    renderWithRouter(<MeasuringPointDetailPage />, {
      initialEntries: ['/admin/messstellen/1'],
    });
    expect(await screen.findByRole('button', { name: /Befüllungen/i })).toBeInTheDocument();
  });

  it('zeigt drei "Bearbeiten"-Knöpfe bei Heizung (Stammdaten + Zähler + Register)', async () => {
    _mockMp(_heizung);
    renderWithRouter(<MeasuringPointDetailPage />, {
      initialEntries: ['/admin/messstellen/1'],
    });
    const editButtons = await screen.findAllByRole('button', { name: /^Bearbeiten$/ });
    // Stammdaten-Card + Physical-Meter-Row + Register-Section = 3
    expect(editButtons.length).toBe(3);
  });

  it('zeigt zwei "Bearbeiten"-Knöpfe bei Strom (kein Register-Editor)', async () => {
    _mockMp(_strom);
    renderWithRouter(<MeasuringPointDetailPage />, {
      initialEntries: ['/admin/messstellen/1'],
    });
    // Strom: Stammdaten-Card + Physical-Meter-Row = 2 (kein Register-Editor,
    // weil Strom feste OBIS-Register hat).
    const editButtons = await screen.findAllByRole('button', { name: /^Bearbeiten$/ });
    expect(editButtons.length).toBe(2);
  });

  it('verlinkt eine Nicht-Lieferungs-Register-Zeile auf die gefilterten Erfassungen', async () => {
    _mockMp(_strom);
    renderWithRouter(<MeasuringPointDetailPage />, {
      initialEntries: ['/admin/messstellen/1'],
    });
    const link = await screen.findByRole('link', { name: /^Messungen zu Register 1\.8\.0 Bezug/ });
    expect(link).toHaveAttribute('href', '/erfassungen?mp=1&obis=1.8.0');
  });
});

describe('MeasuringPointDetailPage Register bearbeiten: Nachfüllbar', () => {
  const SWITCH_NAME = 'Tankstand: Nachfüllbar (Lieferungen)';

  async function openRegisterEditor(mp: MeasuringPointRead) {
    _mockMp(mp);
    renderWithRouter(<MeasuringPointDetailPage />, {
      initialEntries: ['/admin/messstellen/1'],
    });
    const editButtons = await screen.findAllByRole('button', { name: /^Bearbeiten$/ });
    fireEvent.click(editButtons[editButtons.length - 1]!);
  }

  function withDeliveries(accepts_deliveries: boolean): MeasuringPointRead {
    return {
      ..._heizung,
      physical_meters: _heizung.physical_meters.map((m) => ({
        ...m,
        registers: m.registers.map((r) => ({ ...r, accepts_deliveries })),
      })),
    };
  }

  it('schaltet ein bestehendes Register per PATCH um und zeigt den neuen Stand', async () => {
    await openRegisterEditor(_heizung);
    let body: unknown = null;
    server.use(
      http.patch('/api/v1/registers/200', async ({ request }) => {
        body = await request.json();
        server.use(
          http.get('/api/v1/measuring-points/1', () => HttpResponse.json(withDeliveries(false))),
        );
        return HttpResponse.json({});
      }),
    );

    const toggle = screen.getByRole('switch', { name: SWITCH_NAME });
    expect(toggle).toBeChecked();
    fireEvent.click(toggle);

    await waitFor(() =>
      expect(screen.getByRole('switch', { name: SWITCH_NAME })).not.toBeChecked(),
    );
    expect(body).toEqual({ accepts_deliveries: false });
  });

  it('zeigt am Register, warum das Ausschalten abgelehnt wurde', async () => {
    await openRegisterEditor(_heizung);
    server.use(
      http.patch('/api/v1/registers/200', () =>
        HttpResponse.json(
          {
            title: 'Cannot disable deliveries',
            status: 409,
            detail: 'Es existieren bereits 2 Lieferungen an diesem Register.',
          },
          { status: 409 },
        ),
      ),
    );

    fireEvent.click(screen.getByRole('switch', { name: SWITCH_NAME }));

    expect(await screen.findByRole('alert')).toHaveTextContent('2 Lieferungen');
    expect(screen.getByRole('switch', { name: SWITCH_NAME })).toBeChecked();
    expect(screen.getByRole('switch', { name: SWITCH_NAME })).toBeEnabled();
  });

  it('bietet den Schalter bei Fernwärme nur an, wenn er fälschlich an ist', async () => {
    await openRegisterEditor({ ...withDeliveries(false), heating_source: 'district_heat' });
    expect(screen.getByRole('button', { name: 'Register löschen' })).toBeInTheDocument();
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
  });

  it('lässt ein fälschlich nachfüllbares Fernwärme-Register ausschalten', async () => {
    await openRegisterEditor({ ..._heizung, heating_source: 'district_heat' });
    expect(screen.getByRole('switch', { name: SWITCH_NAME })).toBeChecked();
  });
});

describe('MeasuringPointDetailPage Eigentümer-Historie', () => {
  const _owners = [
    { id: 5, name: 'Alice GmbH' },
    { id: 6, name: 'Bob AG' },
  ];
  const _ownerHistory = [
    { id: 31, owner_id: 5, owner_name: 'Alice GmbH', valid_from: '2024-01-01', valid_to: null },
    { id: 30, owner_id: 6, owner_name: 'Bob AG', valid_from: '2022-01-01', valid_to: '2023-06-01' },
  ];

  function _mockOwners() {
    server.use(
      http.get('/api/v1/measuring-points/1/owners', () => HttpResponse.json(_ownerHistory)),
      http.get('/api/v1/owners', () => HttpResponse.json(_owners)),
    );
  }

  it('zeigt pro Periode Bearbeiten/Löschen-Buttons und einen "Periode hinzufügen"-Knopf', async () => {
    _mockMp(_strom);
    _mockOwners();
    renderWithRouter(<MeasuringPointDetailPage />, {
      initialEntries: ['/admin/messstellen/1'],
    });
    expect(await screen.findByText('Alice GmbH')).toBeInTheDocument();
    expect(screen.getByText('Bob AG')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Periode bearbeiten' })).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: 'Periode löschen' })).toHaveLength(2);
    expect(screen.getByRole('button', { name: /^Periode hinzufügen$/ })).toBeInTheDocument();
  });

  it('legt eine neue historische Periode per POST an', async () => {
    _mockMp(_strom);
    _mockOwners();
    let postBody: unknown = null;
    server.use(
      http.post('/api/v1/measuring-points/1/owners', async ({ request }) => {
        postBody = await request.json();
        return HttpResponse.json(
          {
            id: 32,
            owner_id: 6,
            owner_name: 'Bob AG',
            valid_from: '2020-01-01',
            valid_to: '2021-01-01',
          },
          { status: 201 },
        );
      }),
    );
    renderWithRouter(<MeasuringPointDetailPage />, {
      initialEntries: ['/admin/messstellen/1'],
    });
    await _clickWhenEnabled(/^Periode hinzufügen$/);
    await _pickOption('Eigentümer', 'Bob AG');
    fireEvent.change(screen.getByLabelText(/Gültig ab/i), { target: { value: '2020-01-01' } });
    fireEvent.change(screen.getByLabelText(/Gültig bis/i), { target: { value: '2021-01-01' } });
    fireEvent.click(screen.getByRole('button', { name: /Speichern/i }));
    await waitFor(() => expect(postBody).not.toBeNull());
    expect(postBody).toEqual({
      owner_id: 6,
      valid_from: '2020-01-01',
      valid_to: '2021-01-01',
    });
  });

  it('bearbeitet eine bestehende Periode per PATCH (Formular vorbefüllt)', async () => {
    _mockMp(_strom);
    _mockOwners();
    let patchBody: unknown = null;
    server.use(
      http.patch('/api/v1/measuring-points/1/owners/30', async ({ request }) => {
        patchBody = await request.json();
        return HttpResponse.json({
          id: 30,
          owner_id: 6,
          owner_name: 'Bob AG',
          valid_from: '2022-01-01',
          valid_to: '2023-12-31',
        });
      }),
    );
    renderWithRouter(<MeasuringPointDetailPage />, {
      initialEntries: ['/admin/messstellen/1'],
    });
    // Zweite Zeile = geschlossene Periode von Bob AG (id 30).
    const editButtons = await screen.findAllByRole('button', { name: 'Periode bearbeiten' });
    fireEvent.click(editButtons[1]!);
    expect(await screen.findByRole('button', { name: 'Eigentümer Bob AG' })).toBeInTheDocument();
    expect(screen.getByLabelText(/Gültig ab/i)).toHaveValue('2022-01-01');
    fireEvent.change(screen.getByLabelText(/Gültig bis/i), { target: { value: '2023-12-31' } });
    fireEvent.click(screen.getByRole('button', { name: /Speichern/i }));
    await waitFor(() => expect(patchBody).not.toBeNull());
    expect(patchBody).toEqual({
      owner_id: 6,
      valid_from: '2022-01-01',
      valid_to: '2023-12-31',
    });
  });

  it('löscht eine Periode nach Bestätigung per DELETE', async () => {
    _mockMp(_strom);
    _mockOwners();
    let deleted = false;
    server.use(
      http.delete('/api/v1/measuring-points/1/owners/30', () => {
        deleted = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderWithRouter(<MeasuringPointDetailPage />, {
      initialEntries: ['/admin/messstellen/1'],
    });
    const deleteButtons = await screen.findAllByRole('button', { name: 'Periode löschen' });
    fireEvent.click(deleteButtons[1]!);
    await answerDialog(/„Bob AG“ löschen\?/, 'Löschen');
    await waitFor(() => expect(deleted).toBe(true));
  });

  it('zeigt einen 422-Validierungsfehler des Backends im Formular an', async () => {
    _mockMp(_strom);
    _mockOwners();
    server.use(
      http.post('/api/v1/measuring-points/1/owners', () =>
        HttpResponse.json(
          {
            title: 'Period overlaps existing assignment',
            detail: 'Die Periode ueberschneidet sich mit einer bestehenden Eigentuemer-Periode.',
            status: 422,
          },
          { status: 422, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      ),
    );
    renderWithRouter(<MeasuringPointDetailPage />, {
      initialEntries: ['/admin/messstellen/1'],
    });
    await _clickWhenEnabled(/^Periode hinzufügen$/);
    await _pickOption('Eigentümer', 'Alice GmbH');
    fireEvent.change(screen.getByLabelText(/Gültig ab/i), { target: { value: '2024-06-01' } });
    fireEvent.click(screen.getByRole('button', { name: /Speichern/i }));
    expect(
      await screen.findByText(/ueberschneidet sich mit einer bestehenden/i),
    ).toBeInTheDocument();
  });
});

describe('MeasuringPointDetailPage Lieferanten-Historie', () => {
  const _suppliers = [
    { id: 7, name: 'Stadtwerke' },
    { id: 8, name: 'Regionalwerk' },
  ];
  const _supplierHistory = [
    {
      id: 41,
      supplier_id: 7,
      supplier_name: 'Stadtwerke',
      valid_from: '2024-01-01',
      valid_to: null,
    },
    {
      id: 40,
      supplier_id: 8,
      supplier_name: 'Regionalwerk',
      valid_from: '2022-01-01',
      valid_to: '2023-06-01',
    },
  ];

  function _mockSuppliers() {
    server.use(
      http.get('/api/v1/measuring-points/1/suppliers', () => HttpResponse.json(_supplierHistory)),
      http.get('/api/v1/suppliers', () => HttpResponse.json(_suppliers)),
    );
  }

  it('zeigt die Lieferanten-Perioden mit Editor-Buttons und Wechsel-Knopf', async () => {
    _mockMp(_strom);
    _mockSuppliers();
    renderWithRouter(<MeasuringPointDetailPage />, {
      initialEntries: ['/admin/messstellen/1'],
    });
    expect(await screen.findByText('Stadtwerke')).toBeInTheDocument();
    expect(screen.getByText('Regionalwerk')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Lieferanten-Periode bearbeiten' })).toHaveLength(
      2,
    );
    expect(screen.getAllByRole('button', { name: 'Lieferanten-Periode löschen' })).toHaveLength(2);
    expect(
      screen.getByRole('button', { name: 'Lieferanten-Periode hinzufügen' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Lieferant wechseln/i })).toBeInTheDocument();
  });

  it('führt einen Lieferantenwechsel per POST /change-supplier durch', async () => {
    _mockMp(_strom);
    _mockSuppliers();
    let postBody: unknown = null;
    server.use(
      http.post('/api/v1/measuring-points/1/change-supplier', async ({ request }) => {
        postBody = await request.json();
        return HttpResponse.json(_strom);
      }),
    );
    renderWithRouter(<MeasuringPointDetailPage />, {
      initialEntries: ['/admin/messstellen/1'],
    });
    await _clickWhenEnabled(/Lieferant wechseln/i);
    await _pickOption('Neuer Lieferant', 'Regionalwerk');
    fireEvent.change(screen.getByLabelText(/Wechsel zum/i), { target: { value: '2025-06-01' } });
    fireEvent.click(screen.getByRole('button', { name: /^Wechseln$/ }));
    await waitFor(() => expect(postBody).not.toBeNull());
    expect(postBody).toEqual({ supplier_id: 8, valid_from: '2025-06-01' });
  });

  it('legt eine neue historische Lieferanten-Periode per POST an', async () => {
    _mockMp(_strom);
    _mockSuppliers();
    let postBody: unknown = null;
    server.use(
      http.post('/api/v1/measuring-points/1/suppliers', async ({ request }) => {
        postBody = await request.json();
        return HttpResponse.json(
          {
            id: 42,
            supplier_id: 8,
            supplier_name: 'Regionalwerk',
            valid_from: '2020-01-01',
            valid_to: '2021-01-01',
          },
          { status: 201 },
        );
      }),
    );
    renderWithRouter(<MeasuringPointDetailPage />, {
      initialEntries: ['/admin/messstellen/1'],
    });
    await _clickWhenEnabled('Lieferanten-Periode hinzufügen');
    await _pickOption('Lieferant', 'Regionalwerk');
    fireEvent.change(screen.getByLabelText(/Gültig ab/i), { target: { value: '2020-01-01' } });
    fireEvent.change(screen.getByLabelText(/Gültig bis/i), { target: { value: '2021-01-01' } });
    fireEvent.click(screen.getByRole('button', { name: /Speichern/i }));
    await waitFor(() => expect(postBody).not.toBeNull());
    expect(postBody).toEqual({
      supplier_id: 8,
      valid_from: '2020-01-01',
      valid_to: '2021-01-01',
    });
  });
});

describe('MeasuringPointDetailPage Verbrauchskurve — Datumsfilter', () => {
  it('bietet den Zeitraum auch bei leerer Kurve an', async () => {
    _mockMp(_strom);
    renderWithRouter(<MeasuringPointDetailPage />, {
      initialEntries: ['/admin/messstellen/1'],
    });
    expect(await screen.findByTestId('global-date-range')).toBeInTheDocument();
    expect(screen.getByText(/Im gewählten Zeitraum/)).toBeInTheDocument();
  });

  it('sendet den globalen Datumsbereich als from_at/to_at an die Consumption-Query', async () => {
    window.sessionStorage.setItem(
      'app.dateRange',
      JSON.stringify({ from: '2025-01-01', to: '2025-12-31' }),
    );
    let consumptionUrl: string | null = null;
    server.use(
      http.get('/api/v1/measuring-points/1', () => HttpResponse.json(_strom)),
      http.get('/api/v1/measuring-points/1/consumption', ({ request }) => {
        consumptionUrl = request.url;
        return HttpResponse.json([]);
      }),
      http.get('/api/v1/measuring-points/1/state', () => HttpResponse.json([])),
      http.get('/api/v1/measuring-points/1/users', () => HttpResponse.json([])),
      http.get('/api/v1/locations', () => HttpResponse.json([])),
      http.get('/api/v1/qr-tokens', () => HttpResponse.json([])),
    );
    renderWithRouter(<MeasuringPointDetailPage />, {
      initialEntries: ['/admin/messstellen/1'],
    });
    await waitFor(() => expect(consumptionUrl).not.toBeNull());
    const url = new URL(consumptionUrl!);
    expect(url.searchParams.get('from_at')).toBe('2025-01-01');
    expect(url.searchParams.get('to_at')).toBe('2025-12-31');
  });
});

describe('MeasuringPointDetailPage Verbrauchskurve — Summen', () => {
  function point(obis_code: string, unit: string, period_end: string, consumption: string) {
    return {
      period_start: '2026-11-01',
      period_end,
      register_id: unit === 'L' ? 201 : 200,
      obis_code,
      consumption,
      unit,
    };
  }

  it('summiert Betriebsstunden und Liter getrennt', async () => {
    _mockMp(_heizung);
    server.use(
      http.get('/api/v1/measuring-points/1/consumption', () =>
        HttpResponse.json([
          point('heat.0', 'h', '2026-12-01', '38.5'),
          point('heat.1', 'L', '2026-12-01', '180'),
          point('heat.0', 'h', '2026-12-31', '5'),
          point('heat.1', 'L', '2026-12-31', '240'),
        ]),
      ),
    );
    renderWithRouter(<MeasuringPointDetailPage />, {
      initialEntries: ['/admin/messstellen/1'],
    });

    const totals = await screen.findAllByText(/gesamt$/);
    expect(totals.map((el) => el.parentElement?.textContent)).toEqual([
      '43,5 h gesamt',
      '420 L gesamt',
    ]);
    expect(screen.getByText('⌀ 21,75 h pro Periode')).toBeInTheDocument();
    expect(screen.getByText('⌀ 210 L pro Periode')).toBeInTheDocument();
  });

  it('zählt HT und NT im Durchschnitt als eine Periode, auch bei versetzter Ablesung', async () => {
    _mockMp(_strom);
    server.use(
      http.get('/api/v1/measuring-points/1/consumption', () =>
        HttpResponse.json([
          point('1.8.1', 'kWh', '2026-12-01', '200'),
          point('1.8.2', 'kWh', '2026-12-02', '100'),
          point('1.8.1', 'kWh', '2026-12-31', '220'),
          point('1.8.2', 'kWh', '2026-12-31', '80'),
        ]),
      ),
    );
    renderWithRouter(<MeasuringPointDetailPage />, {
      initialEntries: ['/admin/messstellen/1'],
    });

    expect(await screen.findByText(/pro Periode$/)).toHaveTextContent('⌀ 300 kWh pro Periode');
  });

  it('trennt Einspeisung vom Bezug und fasst HT und NT zusammen', async () => {
    _mockMp(_strom);
    server.use(
      http.get('/api/v1/measuring-points/1/consumption', () =>
        HttpResponse.json([
          point('1.8.1', 'kWh', '2026-12-01', '200'),
          point('1.8.2', 'kWh', '2026-12-01', '100'),
          point('2.8.1', 'kWh', '2026-12-01', '40'),
          point('2.8.2', 'kWh', '2026-12-01', '10'),
        ]),
      ),
    );
    renderWithRouter(<MeasuringPointDetailPage />, {
      initialEntries: ['/admin/messstellen/1'],
    });

    const bezug = await screen.findByText('kWh Bezug');
    expect(bezug.parentElement).toHaveTextContent('300 kWh Bezug');
    expect(screen.getByText('kWh Einspeisung').parentElement).toHaveTextContent(
      '50 kWh Einspeisung',
    );
    expect(screen.queryByText(/gesamt$/)).not.toBeInTheDocument();
  });
});

describe('MeasuringPointDetailPage Ableseintervall', () => {
  it('zeigt Intervall und Fälligkeit in den Stammdaten', async () => {
    _mockMp({
      ..._strom,
      reading_interval_days: 14,
      last_reading_at: new Date(Date.now() - 20 * 86_400_000).toISOString(),
    });
    renderWithRouter(<MeasuringPointDetailPage />, {
      initialEntries: ['/admin/messstellen/1'],
    });
    const label = await screen.findByText('Ableseintervall');
    expect(label.nextElementSibling).toHaveTextContent('14 Tage');
    expect(screen.getByText('fällig – vor 20 Tagen abgelesen')).toBeInTheDocument();
  });

  it.each([
    [0.2, 'aktuell (in den letzten 24 Stunden abgelesen)'],
    [1.2, 'aktuell (vor 1 Tag abgelesen)'],
    [3.2, 'aktuell (vor 3 Tagen abgelesen)'],
  ])('beschreibt eine Ablesung vor %s Tagen', async (days, text) => {
    _mockMp({
      ..._strom,
      reading_interval_days: 14,
      last_reading_at: new Date(Date.now() - days * 86_400_000).toISOString(),
    });
    renderWithRouter(<MeasuringPointDetailPage />, {
      initialEntries: ['/admin/messstellen/1'],
    });
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it('sendet ein geändertes Intervall per PATCH', async () => {
    let patchBody: Record<string, unknown> | null = null;
    _mockMp({ ..._strom, reading_interval_days: 35, last_reading_at: null });
    server.use(
      http.patch('/api/v1/measuring-points/1', async ({ request }) => {
        patchBody = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ ..._strom, reading_interval_days: 60 });
      }),
    );
    renderWithRouter(<MeasuringPointDetailPage />, {
      initialEntries: ['/admin/messstellen/1'],
    });
    const editButtons = await screen.findAllByRole('button', { name: /^Bearbeiten$/ });
    fireEvent.click(editButtons[0]!);
    const input = await screen.findByLabelText(/Ableseintervall/);
    fireEvent.change(input, { target: { value: '60' } });
    fireEvent.click(screen.getByRole('button', { name: /Speichern/i }));
    await waitFor(() => expect(patchBody).not.toBeNull());
    expect(patchBody!['reading_interval_days']).toBe(60);
  });
});

it('nennt die Seite auch, wenn die Messstelle fehlt', async () => {
  server.use(
    http.get('/api/v1/measuring-points/:id', () =>
      HttpResponse.json({ title: 'Measuring point not found', status: 404 }, { status: 404 }),
    ),
  );
  renderWithRouter(<MeasuringPointDetailPage />);
  expect(await screen.findByText('Messstelle nicht gefunden.')).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 1, name: 'Messstelle' })).toBeInTheDocument();
});

it('nennt die Seite schon, während die Messstelle lädt', () => {
  _mockMp(_strom);
  renderWithRouter(<MeasuringPointDetailPage />);
  expect(screen.getByText('Lade…')).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 1, name: 'Messstelle' })).toBeInTheDocument();
});

it('behält den Seitentitel, während der Name bearbeitet wird', async () => {
  _mockMp(_strom);
  renderWithRouter(<MeasuringPointDetailPage />);
  const { name } = _strom;
  fireEvent.click((await screen.findAllByRole('button', { name: 'Namen bearbeiten' }))[0]!);
  expect(screen.getByLabelText('Name')).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 1, name })).toBeInTheDocument();
});

describe('MeasuringPointDetailPage Löschen', () => {
  it('nennt den Grund, wenn noch Erfassungen daran hängen, und bleibt auf der Seite', async () => {
    _mockMp(_strom);
    server.use(
      http.delete('/api/v1/measuring-points/1', () =>
        HttpResponse.json(
          { title: 'Cannot delete', status: 409, detail: 'Es existieren bereits 3 Erfassungen.' },
          { status: 409 },
        ),
      ),
    );
    renderWithRouter(<MeasuringPointDetailPage />, { initialEntries: ['/admin/messstellen/1'] });
    fireEvent.click(await screen.findByRole('button', { name: 'Messstelle löschen' }));
    await answerDialog(/^Messstelle „.*“ löschen\?$/, 'Löschen');
    expect(await screen.findByText('Es existieren bereits 3 Erfassungen.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Messstelle löschen' })).toBeInTheDocument();
  });

  it('führt nach dem Löschen zur Liste, ohne Zurück auf die gelöschte Messstelle', async () => {
    _mockMp(_strom);
    server.use(
      http.delete('/api/v1/measuring-points/1', () => new HttpResponse(null, { status: 204 })),
    );
    renderWithRouter(<MeasuringPointDetailPage />, { initialEntries: ['/admin/messstellen/1'] });
    fireEvent.click(await screen.findByRole('button', { name: 'Messstelle löschen' }));
    await answerDialog(/^Messstelle „.*“ löschen\?$/, 'Löschen');
    await waitFor(() =>
      expect(stableNavigate).toHaveBeenCalledWith('/admin/messstellen', { replace: true }),
    );
  });
});
