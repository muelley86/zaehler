/** Einzelheiten, Tabelle und Spalte der Erfassungen; Filtermarken am Handy. */

import { http, HttpResponse } from 'msw';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import * as overviewStore from '@/features/overview/overviewStore';
import { api } from '@/lib/api';
import { renderWithRouter } from '@/tests/render';
import { server } from '@/tests/server';

import { clearReadingsListCache } from './readingsListCache';
import { ReadingsListPage } from './ReadingsListPage';

const { authState } = vi.hoisted(() => ({ authState: { role: 'admin' } }));
vi.mock('@/features/auth/auth-context', () => ({
  useAuth: () => ({ me: { id: 1, username: 'anna', role: authState.role, is_active: true } }),
}));

const MP = {
  id: 1,
  name: 'Pumpe',
  type: 'electricity',
  location_id: 3,
  location_name: 'Keller',
  physical_meters: [
    {
      id: 10,
      serial_number: 'SN-77',
      transformer_factor: 40,
      registers: [
        { id: 100, obis_code: '1.8.0', label: 'Bezug', unit: 'kWh', accepts_deliveries: false },
      ],
    },
  ],
};

function entry(id: number, value: string, over: Record<string, unknown> = {}) {
  return {
    kind: 'reading',
    previous_value: '100',
    delivery: null,
    reading: {
      id,
      register_id: 100,
      value,
      reading_at: `2026-12-${String(id).padStart(2, '0')}T12:00:00Z`,
      note: null,
      created_at: '2026-12-31T10:00:00Z',
      created_by_user_id: 2,
      created_by_username: 'bernd',
      photos: [],
      ...over,
    },
  };
}

let listed: ReturnType<typeof entry>[];
let width: number;
let widthListeners: (() => void)[];

function setWidth(next: number) {
  width = next;
  act(() => widthListeners.forEach((notify) => notify()));
}

beforeEach(() => {
  clearReadingsListCache();
  authState.role = 'admin';
  width = 390;
  widthListeners = [];
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query) =>
      ({
        get matches() {
          const min = /min-width: (\d+)px/.exec(query)?.[1];
          return min !== undefined && width >= Number(min);
        },
        media: query,
        addEventListener: (_: string, notify: () => void) => widthListeners.push(notify),
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );
  const realGet = api.getWithMeta.bind(api);
  vi.spyOn(api, 'getWithMeta').mockImplementation((path) => realGet(path));
  listed = [
    entry(20, '112.5', {
      note: 'Anzeige blinkt',
      photos: [
        { id: 1, photo_lat: null, photo_lon: null },
        { id: 2, photo_lat: null, photo_lon: null },
      ],
    }),
    entry(10, '101'),
  ];
  server.use(
    http.get('/api/v1/measuring-points', () => HttpResponse.json([MP])),
    http.get('/api/v1/entries', () =>
      HttpResponse.json({ items: listed, total: listed.length, next_cursor: null }),
    ),
    http.delete('/api/v1/readings/:id', ({ params }) => {
      listed = listed.filter((e) => e.reading.id !== Number(params['id']));
      return new HttpResponse(null, { status: 204 });
    }),
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  window.sessionStorage.clear();
});

const row = (value: string) => screen.findByRole('button', { name: new RegExp(`Pumpe.*${value}`) });

describe('am Handy', () => {
  it('nennt in der Zeile Messstelle, Register, Ort, Stand und Verbrauch', async () => {
    renderWithRouter(<ReadingsListPage />);
    expect(await row('112,5')).toHaveAccessibleName(
      /^Strom Pumpe 1\.8\.0 20\.12\.2026, 13:00, Keller Fotos Notiz 112,5 kWh \+500$/,
    );
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('Antippen öffnet alle Angaben samt Fotos', async () => {
    const user = userEvent.setup();
    renderWithRouter(<ReadingsListPage />);
    await user.click(await row('112,5'));
    const dialog = await screen.findByRole('dialog', { name: 'Erfassung' });
    for (const text of [
      'Keller',
      '20.12.2026, 13:00',
      '100 kWh',
      '+500 kWh',
      'Verbrauch (× 40)',
      '1.8.0, Bezug',
      'SN-77',
      'bernd',
      '31.12.2026, 11:00',
      'Anzeige blinkt',
    ]) {
      expect(within(dialog).getByText(text)).toBeInTheDocument();
    }
    await user.click(within(dialog).getByRole('button', { name: 'Foto 2 vergrößern' }));
    expect(screen.getByText('2 / 2')).toBeInTheDocument();
    // Escape gilt zuerst den Fotos, der Dialog bleibt.
    await user.keyboard('{Escape}');
    expect(screen.queryByText('2 / 2')).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Erfassung' })).toBeInTheDocument();
  });

  it('Löschen nennt den Eintrag, entfernt ihn und frischt die Übersicht auf', async () => {
    const refreshOverview = vi.spyOn(overviewStore, 'refreshOverview').mockResolvedValue();
    const user = userEvent.setup();
    renderWithRouter(<ReadingsListPage />);
    await user.click(await row('112,5'));
    await user.click(await screen.findByRole('button', { name: 'Löschen' }));
    const question = await screen.findByRole('dialog', { name: 'Erfassung löschen?' });
    expect(question).toHaveTextContent('Erfassung Pumpe 1.8.0 vom 20.12.2026, 13:00: 112,5 kWh');
    await user.click(within(question).getByRole('button', { name: 'Löschen' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(screen.queryByText(/112,5/)).toBeNull());
    expect(await row('101')).toBeInTheDocument();
    expect(refreshOverview).toHaveBeenCalledTimes(1);
    expect(document.documentElement.style.overflow).toBe('');
  });

  it('ein Erfasser erfährt, warum er einen fremden Eintrag nicht ändern kann', async () => {
    authState.role = 'recorder';
    const user = userEvent.setup();
    renderWithRouter(<ReadingsListPage />);
    await user.click(await row('112,5'));
    expect(screen.queryByRole('button', { name: 'Bearbeiten' })).toBeNull();
    expect(screen.getByText(/nur eigene Erfassungen/)).toBeInTheDocument();
  });

  it('„Abbrechen“ im Formular führt zu den Einzelheiten zurück, der Fokus bleibt im Dialog', async () => {
    const user = userEvent.setup();
    renderWithRouter(<ReadingsListPage />);
    await user.click(await row('112,5'));
    await user.click(screen.getByRole('button', { name: 'Bearbeiten' }));
    const dialog = screen.getByRole('dialog', { name: 'Erfassung bearbeiten' });
    await waitFor(() => expect(dialog).toContainElement(document.activeElement as HTMLElement));
    await user.click(screen.getByRole('button', { name: 'Abbrechen' }));
    expect(screen.getByRole('dialog', { name: 'Erfassung' })).toBeInTheDocument();
  });

  it('der Einwand des Servers steht im Formular, erst „Trotzdem speichern“ übergeht ihn', async () => {
    const sent: unknown[] = [];
    server.use(
      http.patch('/api/v1/readings/20', async ({ request }) => {
        const body = (await request.json()) as { acknowledge_warnings: boolean };
        sent.push(body);
        if (body.acknowledge_warnings) return HttpResponse.json({});
        return HttpResponse.json(
          {
            title: 'Warnung',
            status: 400,
            detail: 'Kleiner als der vorige Stand.',
            acknowledge_field: 'acknowledge_warnings',
          },
          { status: 400 },
        );
      }),
    );
    const user = userEvent.setup();
    renderWithRouter(<ReadingsListPage />);
    await user.click(await row('112,5'));
    await user.click(screen.getByRole('button', { name: 'Bearbeiten' }));
    const field = screen.getByLabelText('Stand (kWh)');
    await user.clear(field);
    await user.type(field, '90,25');
    await user.click(screen.getByRole('button', { name: 'Speichern' }));
    expect(await screen.findByText('Kleiner als der vorige Stand.')).toBeInTheDocument();

    // Mit einem anderen Wert gilt der Einwand nicht mehr.
    await user.type(field, '5');
    expect(screen.queryByText('Kleiner als der vorige Stand.')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Speichern' }));
    await user.click(await screen.findByRole('button', { name: 'Trotzdem speichern' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sent.at(-1)).toEqual({
      note: 'Anzeige blinkt',
      acknowledge_warnings: true,
      value: '90.255',
    });
  });

  it('im Auswahlmodus markiert Antippen nur, gesperrte Einträge bleiben unmarkiert', async () => {
    authState.role = 'recorder';
    listed = [
      entry(20, '112.5', { created_by_user_id: 1, created_at: new Date().toISOString() }),
      entry(10, '101'),
    ];
    const user = userEvent.setup();
    renderWithRouter(<ReadingsListPage />);
    await row('112,5');
    await user.click(screen.getByRole('button', { name: 'Auswählen' }));
    await user.click(screen.getByText('112,5'));
    await user.click(screen.getByText('101'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('1 ausgewählt')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /vom 10\.12\.2026/ })).toBeDisabled();
  });

  it('eine Marke entfernt genau ihren Filter', async () => {
    const user = userEvent.setup();
    renderWithRouter(<ReadingsListPage />, { initialEntries: ['/?mp=1&obis=1.8.0'] });
    await user.click(await screen.findByRole('button', { name: 'Pumpe entfernen' }));
    expect(screen.queryByRole('button', { name: 'Pumpe entfernen' })).toBeNull();
    expect(screen.getByRole('button', { name: '1.8.0 entfernen' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Filter (1 aktiv)' })).toBeInTheDocument();
  });
});

describe('ab 768 px', () => {
  it('zeigt eine Tabelle, die Zeile öffnet den Dialog', async () => {
    width = 1000;
    const user = userEvent.setup();
    renderWithRouter(<ReadingsListPage />);
    const table = await screen.findByRole('table');
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((th) => th.textContent),
    ).toEqual(['Datum', 'Messstelle', 'Ort', 'Stand', 'Verbrauch', 'Erfasst von']);
    await user.click(within(table).getByText('112,5'));
    expect(await screen.findByRole('dialog', { name: 'Erfassung' })).toBeInTheDocument();
  });
});

describe('ab 1200 px', () => {
  const column = () => screen.findByRole('complementary', { name: 'Gewählter Eintrag' });

  it('steht rechts der erste Eintrag, ein Klick wechselt ihn ohne Dialog', async () => {
    width = 1300;
    const user = userEvent.setup();
    renderWithRouter(<ReadingsListPage />);
    expect(await column()).toHaveTextContent('112,5 kWh');
    await user.click(within(screen.getByRole('table')).getByText('101'));
    expect(await column()).toHaveTextContent('101 kWh');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('nach dem Löschen zeigt die Spalte nicht den alten Eintrag', async () => {
    width = 1300;
    const user = userEvent.setup();
    renderWithRouter(<ReadingsListPage />);
    await user.click(within(await column()).getByRole('button', { name: 'Löschen' }));
    const question = await screen.findByRole('dialog', { name: 'Erfassung löschen?' });
    await user.click(within(question).getByRole('button', { name: 'Löschen' }));
    await waitFor(async () => expect(await column()).toHaveTextContent('101 kWh'));
  });

  it('wird das Fenster schmaler, bleibt der gewählte Eintrag samt Eingabe offen', async () => {
    width = 1300;
    const user = userEvent.setup();
    renderWithRouter(<ReadingsListPage />);
    await user.click(within(await column()).getByRole('button', { name: 'Bearbeiten' }));
    await user.type(await screen.findByRole('textbox', { name: 'Notiz' }), '!');
    setWidth(390);
    expect(screen.getByRole('textbox', { name: 'Notiz' })).toHaveValue('Anzeige blinkt!');
    expect(screen.queryByRole('complementary')).toBeNull();
  });
});
