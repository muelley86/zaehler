/** Erfassungsformular: Meldungen am Feld, Zeitpunkt, Warnungen im Formular, `onSaved`. */

import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { cp, dashboardItem, dashboardResponse } from '@/features/dashboard/testFixtures';
import { clearOverview } from '@/features/overview/overviewStore';
import { resetOfflineDbForTests } from '@/lib/offline/db';
import { enqueueGroup } from '@/lib/offline/outbox';
import type { RegisterRead, RegisterStateRead } from '@/lib/types';
import { renderWithRouter } from '@/tests/render';
import { server } from '@/tests/server';

import { resetRecordFormsForTests } from './formStore';
import { RecordPanel } from './RecordPanel';
import type { SavedGroup } from './RecordPanel';

vi.mock('@/features/auth/auth-context', () => ({
  useAuth: () => ({ me: { id: 1, username: 'admin', role: 'admin', is_active: true } }),
}));

const NOW = new Date(2027, 0, 1, 12);
const LAST_AT = new Date(2026, 11, 22, 12).toISOString();

const register = (id: number, patch: Partial<RegisterRead> = {}): RegisterRead => ({
  id,
  obis_code: '1.8.0',
  label: 'Bezug',
  unit: 'kWh',
  is_active: true,
  max_value: '0',
  accepts_deliveries: false,
  ...patch,
});
const HT = register(100, { obis_code: '1.8.1', label: 'Bezug HT' });
const NT = register(101, { obis_code: '1.8.2', label: 'Bezug NT' });
const TANK = register(100, {
  obis_code: 'oil',
  label: 'Tank',
  unit: 'L',
  accepts_deliveries: true,
});

const stateOf = (r: RegisterRead, value = '100'): RegisterStateRead => ({
  register_id: r.id,
  physical_meter_id: 10,
  obis_code: r.obis_code,
  label: r.label,
  unit: r.unit,
  is_active: true,
  accepts_deliveries: r.accepts_deliveries,
  last_reading_at: LAST_AT,
  last_reading_value: value,
  refilled_since: '0',
  current_value: value,
});

interface PostedBody {
  register_id: number;
  reading_at: string;
  note: string | null;
  acknowledge_warnings: boolean;
}

/** Messstelle 1 mit den Registern; weitere Messstellen nach Bedarf. */
function mockPoints(registers: RegisterRead[], patch: Record<string, unknown> = {}) {
  const point = (id: number, name: string, own: RegisterRead[], more = {}) => ({
    id,
    name,
    type: 'electricity',
    heating_source: null,
    location_name: 'Keller',
    installation_location: 'Zählerschrank links',
    transformer_factor: null,
    physical_meters: [{ id: id * 10, removed_at: null, registers: own }],
    ...more,
  });
  server.use(
    http.get('/api/v1/measuring-points', () =>
      HttpResponse.json([point(1, 'Haus', registers, patch), point(2, 'Scheune', [register(200)])]),
    ),
    http.get('/api/v1/measuring-points/:id/state', ({ params }) =>
      HttpResponse.json(params['id'] === '1' ? registers.map((r) => stateOf(r)) : []),
    ),
  );
}

/** Zeichnet die POSTs auf; `answer` ohne Ergebnis heißt gespeichert mit ID `register + 1000`. */
function mockReadings(answer: (body: PostedBody, count: number) => Response | null = () => null) {
  const posted: PostedBody[] = [];
  server.use(
    http.post('/api/v1/readings', async ({ request }) => {
      const body = (await request.json()) as PostedBody;
      posted.push(body);
      return (
        answer(body, posted.length) ??
        HttpResponse.json({ id: body.register_id + 1000 }, { status: 201 })
      );
    }),
  );
  return posted;
}

const warning = () =>
  HttpResponse.json(
    {
      title: 'Plausibilität',
      detail: 'Wert ist kleiner.',
      status: 400,
      acknowledge_field: 'acknowledge_warnings',
    },
    { status: 400 },
  );
const warnFor = (registerId: number) => (body: PostedBody) =>
  body.register_id === registerId && !body.acknowledge_warnings ? warning() : null;

const field = (r: RegisterRead) =>
  screen.getByRole('textbox', { name: new RegExp(`^${r.label} `) });
/** Auch „Foto aufnehmen“ beginnt so; die Zeile ist die mit `aria-expanded`. */
function row(name: 'Zeitpunkt' | 'Foto' | 'Notiz'): HTMLElement {
  const buttons = screen.getAllByRole('button', { name: new RegExp(`^${name} `) });
  const found = buttons.find((button) => button.hasAttribute('aria-expanded'));
  if (!found) throw new Error(`Zeile ${name} fehlt`);
  return found;
}
const save = () => screen.getByRole('button', { name: 'Speichern' });
const isoAt = (hour: number, minute = 0) => new Date(2027, 0, 1, hour, minute).toISOString();

async function open(props: Partial<Parameters<typeof RecordPanel>[0]> = {}) {
  const onSaved = vi.fn<(group: SavedGroup, message: string) => void>();
  const view = renderWithRouter(
    <RecordPanel mpId={1} suggestedMonth={null} onSaved={onSaved} {...props} />,
  );
  await screen.findByRole('heading', { name: 'Haus' });
  await waitFor(() => expect(screen.getAllByText(/^zuletzt/).length).toBeGreaterThan(0));
  return { ...view, onSaved, user: userEvent.setup() };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  globalThis.indexedDB = new IDBFactory();
  resetOfflineDbForTests();
  sessionStorage.clear();
  resetRecordFormsForTests();
  clearOverview();
  server.use(
    http.get('/api/v1/dashboard', () => HttpResponse.json(dashboardResponse({ items: [] }))),
    http.get('/api/v1/measuring-points/:id/notes', () => HttpResponse.json([])),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('RecordPanel — Angaben und Meldungen am Feld', () => {
  it('zeigt Ort, Einbauort, letzte Ablesung und den letzten Stand mit Einheit und Datum am Feld', async () => {
    mockPoints([HT, NT]);
    await open();
    expect(screen.getByText(/Keller · Zählerschrank links/)).toBeInTheDocument();
    expect(screen.getByText('Letzte Ablesung 22.12.2026')).toBeInTheDocument();
    expect(field(HT)).toHaveAccessibleDescription(/^zuletzt 22\.12\.2026 100 kWh\s*$/);
  });

  it('kennzeichnet einen Offline-Stand als ausstehend', async () => {
    mockPoints([HT]);
    await enqueueGroup({
      userId: 1,
      readings: [
        {
          registerId: 100,
          mpName: 'Haus',
          registerLabel: 'Bezug HT',
          registerUnit: 'kWh',
          obisCode: '1.8.1',
          value: '120',
          readingAt: new Date(2026, 11, 30, 12).toISOString(),
          note: null,
        },
      ],
      photos: [],
    });
    await open();
    await waitFor(() =>
      expect(field(HT)).toHaveAccessibleDescription(
        /^zuletzt 30\.12\.2026, ausstehend 120 kWh\s*$/,
      ),
    );
  });

  it('nennt den Verbrauch seit der letzten Ablesung mal Wandlerfaktor', async () => {
    mockPoints([HT], { transformer_factor: 50 });
    const { user } = await open();
    await user.type(field(HT), '110');
    expect(screen.getByText('500 kWh seit der letzten Ablesung')).toBeInTheDocument();
  });

  it('warnt bei kleinerem Stand, nicht bei nachfüllbarem Register', async () => {
    mockPoints([HT]);
    const { user, unmount } = await open();
    await user.type(field(HT), '90');
    expect(screen.getByText('Kleiner als der letzte Stand (-10 kWh)')).toBeInTheDocument();
    expect(save()).toBeEnabled();
    unmount();

    sessionStorage.clear();
    mockPoints([TANK]);
    await open();
    await user.type(field(TANK), '90');
    expect(screen.getByText('10 L seit der letzten Ablesung')).toBeInTheDocument();
    expect(screen.queryByText(/Kleiner/)).not.toBeInTheDocument();
  });

  it('auffällig hoher Verbrauch ist nur ein Hinweis', async () => {
    mockPoints([HT]);
    const months = ['2026-09', '2026-10', '2026-12'];
    const consumption = months.map((m) => cp(`${m}-01`, '310', 'kWh', '1.8.1'));
    server.use(
      http.get('/api/v1/dashboard', () =>
        HttpResponse.json(dashboardResponse({ items: [dashboardItem({ id: 1, consumption })] })),
      ),
    );
    const posted = mockReadings();
    const { user, onSaved } = await open();
    await user.type(field(HT), '515');
    expect(
      await screen.findByText('Etwa 4-mal so viel wie im stärksten Monat'),
    ).toBeInTheDocument();
    await user.click(save());
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(posted).toHaveLength(1);
  });

  it('ohne Übersicht (Fehler) gibt es keinen Hinweis und keinen Fehler', async () => {
    mockPoints([HT]);
    server.use(http.get('/api/v1/dashboard', () => HttpResponse.error()));
    const { user } = await open();
    await user.type(field(HT), '5000');
    expect(screen.getByText('4.900 kWh seit der letzten Ablesung')).toBeInTheDocument();
    expect(screen.queryByText(/mal so viel/)).not.toBeInTheDocument();
    expect(screen.queryByTestId('record-error')).not.toBeInTheDocument();
  });

  it('leeres Register heißt „bleibt ohne neuen Stand“, sobald ein anderes ausgefüllt ist', async () => {
    mockPoints([HT, NT]);
    const { user } = await open();
    expect(screen.queryByText('bleibt ohne neuen Stand')).not.toBeInTheDocument();
    await user.type(field(HT), '110');
    expect(screen.getAllByText('bleibt ohne neuen Stand')).toHaveLength(1);
    expect(save()).toBeEnabled();
  });

  it('meldet eine Messstelle, die es nicht (mehr) gibt', async () => {
    mockPoints([HT]);
    renderWithRouter(<RecordPanel mpId={99} suggestedMonth={null} onSaved={vi.fn()} />);
    expect(await screen.findByText(/nicht verfügbar/)).toBeInTheDocument();
  });
});

describe('RecordPanel — Zeitpunkt, Foto und Notiz', () => {
  it('sind eingeklappt und zeigen ihren Wert', async () => {
    mockPoints([HT]);
    const { user } = await open();
    expect(row('Zeitpunkt')).toHaveAttribute('aria-expanded', 'false');
    expect(row('Zeitpunkt')).toHaveTextContent('Jetzt');
    expect(screen.queryByLabelText('Notiz (optional)')).not.toBeInTheDocument();

    await user.click(row('Notiz'));
    expect(row('Notiz')).toHaveAttribute('aria-expanded', 'true');
    await user.type(screen.getByLabelText(/^Notiz/), 'Siegel fehlt');
    await user.click(row('Notiz'));
    expect(row('Notiz')).toHaveTextContent('Siegel fehlt');

    await user.click(row('Foto'));
    await user.upload(screen.getByTestId('record-photo-gallery-input'), [
      new File(['a'], 'a.jpg', { type: 'image/jpeg' }),
      new File(['b'], 'b.jpg', { type: 'image/jpeg' }),
    ]);
    await user.click(row('Foto'));
    expect(row('Foto')).toHaveTextContent('2 Fotos');
  });

  it('„Jetzt“ ist die Uhrzeit beim Speichern, für alle Register dieselbe', async () => {
    mockPoints([HT, NT]);
    const posted = mockReadings(() => {
      vi.setSystemTime(Date.now() + 60_000); // Die Uhr läuft auch während des Sendens.
      return null;
    });
    const { user, onSaved } = await open();
    await user.type(field(HT), '110');
    await user.type(field(NT), '120');
    vi.setSystemTime(new Date(2027, 0, 1, 12, 10));
    await user.click(save());
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(posted.map((body) => body.reading_at)).toEqual([isoAt(12, 10), isoAt(12, 10)]);
  });

  it('Lücke angetippt: bleibt „Jetzt“, Knopf „Stand vom 31.12.“ setzt das Monatsende', async () => {
    mockPoints([HT]);
    const posted = mockReadings();
    const { user, onSaved } = await open({ suggestedMonth: '2026-12' });
    expect(row('Zeitpunkt')).toHaveTextContent('Jetzt');
    await user.click(screen.getByRole('button', { name: 'Stand vom 31.12.' }));
    expect(row('Zeitpunkt')).toHaveTextContent('Monatsende 31.12.2026');

    await user.click(screen.getByRole('button', { name: 'Jetzt verwenden' }));
    expect(row('Zeitpunkt')).toHaveTextContent('Jetzt');

    await user.click(screen.getByRole('button', { name: 'Stand vom 31.12.' }));
    await user.type(field(HT), '110');
    await user.click(save());
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(posted[0]?.reading_at).toBe(new Date(2026, 11, 31, 23, 59, 59).toISOString());
    expect(row('Zeitpunkt')).toHaveTextContent('Jetzt');
  });

  it.each(['2027-01', '2026-13', 'x'])('kein Knopf für den Monat %s', async (suggestedMonth) => {
    mockPoints([HT]);
    await open({ suggestedMonth });
    expect(screen.queryByRole('button', { name: /^Stand vom/ })).not.toBeInTheDocument();
  });

  it('ein geleertes Datum wird nicht gesendet, auch wenn die Zeile zugeklappt ist', async () => {
    mockPoints([HT]);
    const posted = mockReadings();
    const { user } = await open();
    await user.click(row('Zeitpunkt'));
    await user.click(screen.getByRole('button', { name: 'Datum und Uhrzeit' }));
    fireEvent.change(screen.getByLabelText('Ablesedatum'), { target: { value: '' } });
    await user.click(row('Zeitpunkt'));
    await user.type(field(HT), '110');
    await user.click(save());
    expect(await screen.findByTestId('record-error')).toHaveTextContent('Datum und Uhrzeit');
    expect(posted).toEqual([]);
  });

  it('vor der letzten Ablesung gibt es keinen Vergleich', async () => {
    mockPoints([HT]);
    const { user } = await open({ suggestedMonth: '2026-11' });
    await user.type(field(HT), '90');
    expect(screen.getByText(/Kleiner als/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Stand vom 30.11.' }));
    expect(screen.queryByText(/Kleiner als/)).not.toBeInTheDocument();
  });

  it('erste Eingabe nach Mitternacht ist ein Foto: gestrige bleiben draußen', async () => {
    mockPoints([HT]);
    const { user } = await open();
    await user.click(row('Foto'));
    const input = screen.getByTestId('record-photo-gallery-input');
    const photo = (name: string) => new File([name], name, { type: 'image/jpeg' });
    await user.upload(input, [photo('a.jpg'), photo('b.jpg')]);
    expect(row('Foto')).toHaveTextContent('2 Fotos');
    vi.setSystemTime(new Date(2027, 0, 2, 0, 5));
    await user.upload(input, photo('c.jpg'));
    expect(row('Foto')).toHaveTextContent('1 Foto');
  });

  it('Eingabe von gestern wird nicht mit „Jetzt“ von heute gespeichert', async () => {
    mockPoints([HT]);
    const posted = mockReadings();
    const { user } = await open();
    await user.type(field(HT), '110');
    vi.setSystemTime(new Date(2027, 0, 2, 0, 5));
    await user.click(save());
    expect(await screen.findByTestId('record-error')).toHaveTextContent('neuer Tag');
    expect(field(HT)).toHaveValue('');
    expect(posted).toEqual([]);
  });
});

describe('RecordPanel — Warnungen und Abschluss', () => {
  const confirm = () => screen.getByRole('button', { name: 'Trotzdem speichern' });

  async function openWarned(answer = warnFor(101)) {
    mockPoints([HT, NT]);
    const posted = mockReadings(answer);
    const panel = await open();
    await panel.user.type(field(HT), '110');
    await panel.user.type(field(NT), '120');
    await panel.user.click(save());
    await screen.findByRole('button', { name: 'Trotzdem speichern' });
    return { ...panel, posted };
  }

  it('Warnung des Servers steht im Formular; „Trotzdem speichern“ sendet nur dieses Register', async () => {
    const { user, posted, onSaved } = await openWarned();
    expect(screen.getByRole('alert')).toHaveTextContent('Wert ist kleiner.');
    expect(screen.getByTestId('save-bar')).toHaveTextContent('Noch nicht gespeichert: Bezug NT');
    expect(onSaved).not.toHaveBeenCalled();

    vi.setSystemTime(new Date(2027, 0, 1, 12, 10));
    await user.click(confirm());
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(posted.slice(2)).toMatchObject([
      // Der Zeitpunkt des ersten Versuchs: Zu ihm gehört die Warnung.
      { register_id: 101, acknowledge_warnings: true, reading_at: isoAt(12) },
    ]);
  });

  it('„Korrigieren“ setzt den Fokus ins Feld und sendet nichts', async () => {
    const { user, posted } = await openWarned();
    await user.click(screen.getByRole('button', { name: 'Korrigieren' }));
    expect(field(NT)).toHaveFocus();
    expect(field(NT)).toHaveValue('120');
    expect(posted).toHaveLength(2);
  });

  it('geänderter Wert oder Zeitpunkt verwirft die Warnung', async () => {
    const { user, posted } = await openWarned();
    await user.type(field(NT), '5');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    vi.setSystemTime(new Date(2027, 0, 1, 12, 10));
    await user.click(save());
    await screen.findByRole('alert');
    expect(posted[2]).toMatchObject({ acknowledge_warnings: false, reading_at: isoAt(12, 10) });

    await user.click(row('Zeitpunkt'));
    await user.click(screen.getByRole('button', { name: 'Monatsende' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('onSaved kommt einmal mit allen Kennungen, auch nach bestätigter Warnung', async () => {
    const { user, onSaved } = await openWarned();
    await user.click(confirm());
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(onSaved.mock.calls).toEqual([
      [
        { mpId: 1, mpName: 'Haus', readingIds: [1100, 1101], itemIds: [] },
        expect.stringContaining('2 Stände gespeichert'),
      ],
    ]);
    expect(screen.queryByTestId('record-success')).not.toBeInTheDocument();
  });

  it('zurückgehaltenes Feld geleert: fertig, sobald es verlassen wird', async () => {
    const { user, onSaved } = await openWarned();
    await user.clear(field(NT));
    expect(onSaved).not.toHaveBeenCalled(); // Es könnte gleich ein neuer Wert folgen.
    await user.click(row('Zeitpunkt'));
    expect(onSaved.mock.calls).toEqual([
      [{ mpId: 1, mpName: 'Haus', readingIds: [1100], itemIds: [] }, '1 Stand gespeichert.'],
    ]);
  });

  it('zurückgehaltenes Feld geleert und „Speichern“: fertig, ohne Fehlermeldung', async () => {
    const { user, onSaved, posted } = await openWarned();
    await user.clear(field(NT));
    await user.click(save());
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('record-error')).not.toBeInTheDocument();
    expect(posted).toHaveLength(2);
  });

  it('nach einem Fehlschlag kommt onSaved erst mit dem letzten Register', async () => {
    mockPoints([HT, NT]);
    mockReadings((_body, count) =>
      count === 2 ? HttpResponse.json({ title: 'Abgelehnt', status: 409 }, { status: 409 }) : null,
    );
    const { user, onSaved } = await open();
    await user.type(field(HT), '110');
    await user.type(field(NT), '120');
    await user.click(save());
    expect(await screen.findByTestId('record-error')).toHaveTextContent('Abgelehnt');
    expect(screen.getByText('gespeichert')).toBeInTheDocument();
    expect(onSaved).not.toHaveBeenCalled();
    await user.click(save());
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(onSaved.mock.calls[0]?.[0].readingIds).toEqual([1100, 1101]);
  });

  it('Warnung, Notiz, Fotos und Kennungen überstehen Verlassen und Zurückkommen', async () => {
    const { user, unmount, posted } = await openWarned();
    await user.click(row('Notiz'));
    await user.type(screen.getByLabelText(/^Notiz/), 'Siegel');
    await user.click(row('Foto'));
    await user.upload(
      screen.getByTestId('record-photo-gallery-input'),
      new File(['a'], 'a.jpg', { type: 'image/jpeg' }),
    );
    unmount();

    server.use(
      http.post('/api/v1/readings/:id/photos', () => HttpResponse.json({ id: 1 }, { status: 201 })),
    );
    const again = await open();
    expect(row('Notiz')).toHaveTextContent('Siegel');
    expect(row('Foto')).toHaveTextContent('1 Foto');
    await user.click(confirm());
    await waitFor(() => expect(again.onSaved).toHaveBeenCalledTimes(1));
    expect(again.onSaved.mock.calls[0]?.[0].readingIds).toEqual([1100, 1101]);
    expect(posted.at(-1)).toMatchObject({ register_id: 101, note: 'Siegel' });
    expect(row('Notiz')).not.toHaveTextContent('Siegel');
    expect(row('Foto')).toHaveTextContent('Keins');
  });

  it('offline: Warnung sagt, dass nur offline gespeichert wird; onSaved nennt beide Einträge', async () => {
    mockPoints([HT, NT]);
    mockReadings(() => HttpResponse.error());
    const { user, onSaved } = await open();
    await user.type(field(HT), '110');
    await user.type(field(NT), '90');
    await user.click(save());
    expect(await screen.findByRole('alert')).toHaveTextContent('nur offline gespeichert');
    expect(onSaved).not.toHaveBeenCalled();
    await user.click(confirm());
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    const group = onSaved.mock.calls[0]?.[0];
    expect(group?.readingIds).toEqual([]);
    expect(group?.itemIds).toHaveLength(2);
  });

  it.each([
    ['nachfüllbar', TANK, {}],
    ['Zeitpunkt vor der letzten Ablesung', HT, { suggestedMonth: '2026-11' }],
  ])('offline ohne Warnung vor dem kleineren Stand: %s', async (_name, own, props) => {
    mockPoints([own]);
    mockReadings(() => HttpResponse.error());
    const { user, onSaved } = await open(props);
    const suggested = screen.queryByRole('button', { name: 'Stand vom 30.11.' });
    if (suggested) await user.click(suggested);
    await user.type(field(own), '90');
    await user.click(save());
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('unbeobachtet fertig geworden: beim Zurückkommen nur die Meldung, kein onSaved', async () => {
    mockPoints([HT]);
    let answer: () => void = () => {};
    const held = new Promise<void>((resolve) => (answer = resolve));
    server.use(
      http.post('/api/v1/readings', async () => {
        await held;
        return HttpResponse.json({ id: 7 }, { status: 201 });
      }),
    );
    const first = await open();
    await first.user.type(field(HT), '110');
    await first.user.click(save());
    first.unmount();
    answer();
    await waitFor(() => expect(sessionStorage.getItem('app.record.1')).toBeNull());

    const second = await open();
    expect(screen.getByTestId('record-success')).toHaveTextContent('1 Stand gespeichert.');
    expect(row('Zeitpunkt')).toHaveTextContent('Jetzt');
    await second.user.type(field(HT), '120');
    await second.user.click(save());
    await waitFor(() => expect(second.onSaved).toHaveBeenCalledTimes(1));
    expect(second.onSaved.mock.calls[0]?.[0].readingIds).toEqual([7]);
    expect(first.onSaved).not.toHaveBeenCalled();
  });

  it('während des Speicherns zurückgekommen: onSaved kommt bei der neuen Ansicht', async () => {
    mockPoints([HT]);
    let answer: () => void = () => {};
    const held = new Promise<void>((resolve) => (answer = resolve));
    server.use(
      http.post('/api/v1/readings', async () => {
        await held;
        return HttpResponse.json({ id: 7 }, { status: 201 });
      }),
    );
    const first = await open();
    await first.user.type(field(HT), '110');
    await first.user.click(save());
    first.unmount();
    const second = await open();
    answer();
    await waitFor(() => expect(second.onSaved).toHaveBeenCalledTimes(1));
    expect(first.onSaved).not.toHaveBeenCalled();
  });

  const nextDay = () => vi.setSystemTime(new Date(2027, 0, 2, 0, 5));

  it.each(['offen, Tab kommt zurück', 'offen, gleich getippt', 'verlassen'])(
    'Tageswechsel bei offener Warnung verwirft das gestrige Erfassen: %s',
    async (way) => {
      const { onSaved } = await (async () => {
        const warned = await openWarned();
        nextDay();
        if (way === 'verlassen') {
          warned.unmount();
          return open();
        }
        if (way === 'offen, Tab kommt zurück') {
          fireEvent(document, new Event('visibilitychange'));
          expect(screen.queryByText('gespeichert')).not.toBeInTheDocument();
        }
        return warned;
      })();
      const user = userEvent.setup();
      if (way !== 'offen, gleich getippt') {
        await user.click(save());
        expect(screen.getByTestId('record-error')).toHaveTextContent('mindestens einen Wert');
        expect(screen.queryByTestId('record-success')).not.toBeInTheDocument();
        expect(onSaved).not.toHaveBeenCalled();
      }
      mockReadings();
      await user.type(field(HT), '130');
      expect(screen.queryByRole('button', { name: 'Trotzdem speichern' })).not.toBeInTheDocument();
      expect(field(NT)).toHaveValue('');
      await user.clear(field(HT));
      await user.type(field(NT), '140');
      expect(screen.queryByText('gespeichert')).not.toBeInTheDocument();
      await user.click(save());
      await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
      expect(onSaved.mock.calls[0]?.[0].readingIds).toEqual([1101]);
    },
  );

  it('„Trotzdem speichern“ nach Mitternacht: erster Zeitpunkt, kein onSaved', async () => {
    const { user, posted, onSaved } = await openWarned();
    nextDay();
    await user.click(confirm());
    await waitFor(() =>
      expect(screen.getByTestId('record-success')).toHaveTextContent('2 Stände gespeichert'),
    );
    expect(posted[2]).toMatchObject({
      register_id: 101,
      acknowledge_warnings: true,
      reading_at: isoAt(12),
    });
    expect(onSaved).not.toHaveBeenCalled();
    await user.click(save());
    expect(screen.getByTestId('record-error')).toHaveTextContent('mindestens einen Wert');
  });

  it('geleertes Feld und ohne blur abgebaut: beim Wiederkommen steht nichts Halbes da', async () => {
    const { user, unmount, onSaved } = await openWarned();
    await user.click(row('Notiz'));
    await user.type(screen.getByLabelText(/^Notiz/), 'Siegel');
    // Ohne echten Fokus gibt es beim Abbau auch kein blur.
    fireEvent.change(field(NT), { target: { value: '' } });
    unmount();
    const again = await open();
    expect(screen.queryByText('gespeichert')).not.toBeInTheDocument();
    expect(row('Notiz')).toHaveTextContent('Keine');
    expect(onSaved).not.toHaveBeenCalled();
    expect(again.onSaved).not.toHaveBeenCalled();
  });

  it('reicht die Erfolgsmeldung weiter; „Speichern“ ohne Wert erklärt, was fehlt', async () => {
    mockPoints([HT]);
    mockReadings();
    const { user, onSaved } = await open();
    await user.type(field(HT), '110');
    await user.click(save());
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(onSaved.mock.calls[0]?.[1]).toBe('1 Stand gespeichert.');
    expect(screen.queryByTestId('record-success')).not.toBeInTheDocument();
    await user.click(save());
    expect(screen.getByTestId('record-error')).toHaveTextContent('mindestens einen Wert');
  });

  it('Safari (Knopf bekommt keinen Fokus): geleertes Feld und „Speichern“ ohne Fehlermeldung', async () => {
    const { user, onSaved } = await openWarned();
    await user.clear(field(NT));
    fireEvent.pointerDown(save());
    act(() => field(NT).blur());
    fireEvent.click(save());
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('record-error')).not.toBeInTheDocument();
  });

  it('Schlussmeldung zählt die Fotos aller Durchgänge', async () => {
    mockPoints([HT, NT]);
    mockReadings(warnFor(101));
    server.use(
      http.post('/api/v1/readings/:id/photos', () => HttpResponse.json({ id: 1 }, { status: 201 })),
    );
    const { user, onSaved } = await open();
    await user.type(field(HT), '110');
    await user.type(field(NT), '120');
    await user.click(row('Foto'));
    const input = screen.getByTestId('record-photo-gallery-input');
    const photo = (name: string) => new File([name], name, { type: 'image/jpeg' });
    await user.upload(input, [photo('a.jpg'), photo('b.jpg')]);
    await user.click(save());
    await user.click(await screen.findByRole('button', { name: 'Korrigieren' }));
    const [first] = screen.getAllByRole('button', { name: 'Foto entfernen' });
    await user.click(first!);
    await user.upload(input, photo('c.jpg'));
    await user.click(confirm());
    await waitFor(() => expect(onSaved.mock.calls[0]?.[1]).toMatch(/2 Stände.*3 Fotos angehängt/));
  });

  it('das Feld verweist auf Hinweis und Warnung und ist nach der Serverwarnung ungültig', async () => {
    const { user } = await openWarned();
    expect(field(NT)).toHaveAccessibleDescription(/zuletzt 22.12.2026 100 kWh Wert ist kleiner\./);
    expect(field(NT)).toBeInvalid();
    expect(field(HT)).toBeValid();
    await user.clear(field(NT));
    await user.type(field(NT), '90');
    expect(field(NT)).toBeValid();
    expect(field(NT)).toHaveAccessibleDescription(/Kleiner als der letzte Stand/);
  });

  it('„Foto entfernen“ hat am Handy mindestens 40 px Fläche', async () => {
    mockPoints([HT]);
    const { user } = await open();
    await user.click(row('Foto'));
    await user.upload(
      screen.getByTestId('record-photo-gallery-input'),
      new File(['a'], 'a.jpg', { type: 'image/jpeg' }),
    );
    expect(screen.getByRole('button', { name: 'Foto entfernen' })).toHaveClass('h-10', 'w-10');
  });
});

describe('RecordPanel — Bildschirmtastatur', () => {
  const root = document.documentElement;
  const wait = (ms: number) => act(() => new Promise((resolve) => setTimeout(resolve, ms)));
  const ABOVE = 'max-md:scroll-mb-[calc(var(--app-bottom)+var(--save-bar,5rem)+4.5rem)]';
  let scrolled: Element[] = [];
  beforeEach(() => {
    scrolled = [];
    vi.stubGlobal('visualViewport', new EventTarget());
    Element.prototype.scrollIntoView = function (options) {
      expect(options).toEqual({ block: 'nearest' });
      scrolled.push(this);
    };
  });
  afterEach(() => {
    delete root.dataset['keyboard'];
    vi.unstubAllGlobals();
  });

  it('zieht beim Scrollen nicht zurück: derselbe Zustand noch einmal gesetzt zählt nicht', async () => {
    mockPoints([HT]);
    await open();
    act(() => field(HT).focus());
    root.dataset['keyboard'] = 'open';
    await waitFor(() => expect(scrolled).toHaveLength(1));
    for (let i = 0; i < 3; i += 1) {
      root.dataset['keyboard'] = 'open';
      window.visualViewport?.dispatchEvent(new Event('scroll'));
      await wait(0);
    }
    await wait(300);
    expect(scrolled).toHaveLength(1);

    delete root.dataset['keyboard'];
    await wait(0);
    root.dataset['keyboard'] = 'open';
    await waitFor(() => expect(scrolled).toHaveLength(2));
  });

  it('richtet nach dem Ende der Tastaturanimation einmal nach', async () => {
    mockPoints([HT]);
    await open();
    act(() => field(HT).focus());
    root.dataset['keyboard'] = 'open';
    await waitFor(() => expect(scrolled).toHaveLength(1));
    for (let i = 0; i < 3; i += 1) window.visualViewport?.dispatchEvent(new Event('resize'));
    await wait(300);
    expect(scrolled).toHaveLength(2);
  });

  it('richtet nicht nach, wenn der Benutzer inzwischen selbst scrollt', async () => {
    mockPoints([HT]);
    await open();
    act(() => field(HT).focus());
    root.dataset['keyboard'] = 'open';
    await waitFor(() => expect(scrolled).toHaveLength(1));
    window.visualViewport?.dispatchEvent(new Event('resize'));
    fireEvent.touchMove(document.body);
    window.visualViewport?.dispatchEvent(new Event('resize'));
    await wait(300);
    expect(scrolled).toHaveLength(1);
  });

  it('gilt auch für Menge und Notiz einer Lieferung', async () => {
    mockPoints([TANK]);
    const { user } = await open();
    await user.click(screen.getByRole('button', { name: 'Lieferung' }));
    const amount = screen.getByLabelText('Menge (L)');
    const note = screen.getByLabelText('Notiz (optional)');
    root.dataset['keyboard'] = 'open';
    act(() => amount.focus());
    act(() => note.focus());
    await waitFor(() => expect(scrolled).toEqual(expect.arrayContaining([amount, note])));
    expect(amount).toHaveClass(ABOVE);
    expect(note).toHaveClass(ABOVE);
  });

  it('holt das Feld über Meldung und Speichern-Leiste, sobald die Tastatur offen ist', async () => {
    mockPoints([HT, NT]);
    await open();
    act(() => field(HT).focus());
    expect(scrolled).toEqual([]);
    root.dataset['keyboard'] = 'open';
    await waitFor(() => expect(scrolled).toEqual([field(HT)]));
    act(() => field(NT).focus());
    await waitFor(() => expect(scrolled).toEqual([field(HT), field(NT)]));
    expect(field(HT)).toHaveClass(ABOVE);
  });
});

describe('RecordPanel — Stand und Lieferung', () => {
  it('Umschalter „Stand | Lieferung“ nur bei nachfüllbarem Register', async () => {
    mockPoints([TANK]);
    const { user, rerender, onSaved } = await open({ saveLabel: 'Speichern und weiter' });
    await user.click(screen.getByRole('button', { name: 'Lieferung' }));
    expect(screen.getByLabelText('Menge (L)')).toBeInTheDocument();
    // Eine Lieferung führt nie zum nächsten Zähler.
    expect(screen.getByRole('button', { name: 'Lieferung speichern' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /und weiter/ })).not.toBeInTheDocument();

    rerender(<RecordPanel mpId={2} suggestedMonth={null} onSaved={onSaved} />);
    await screen.findByRole('heading', { name: 'Scheune' });
    expect(screen.queryByRole('button', { name: 'Lieferung' })).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /^Bezug / })).toBeInTheDocument();
  });

  it('Fotos überstehen den Wechsel zu „Lieferung“ und zurück; Lieferung meldet leere Listen', async () => {
    mockPoints([TANK]);
    server.use(
      http.post('/api/v1/registers/100/deliveries', () =>
        HttpResponse.json(
          { id: 1, register_id: 100, amount: '500', delivery_at: isoAt(12) },
          { status: 201 },
        ),
      ),
    );
    const { user, onSaved } = await open();
    await user.click(row('Foto'));
    await user.upload(
      screen.getByTestId('record-photo-gallery-input'),
      new File(['a'], 'a.jpg', { type: 'image/jpeg' }),
    );
    await user.click(screen.getByRole('button', { name: 'Lieferung' }));
    await user.type(screen.getByLabelText('Menge (L)'), '500');
    await user.click(screen.getByRole('button', { name: 'Lieferung speichern' }));
    await waitFor(() =>
      expect(onSaved).toHaveBeenCalledWith(
        { mpId: 1, mpName: 'Haus', readingIds: [], itemIds: [] },
        '',
      ),
    );
    await user.click(screen.getByRole('button', { name: 'Stand' }));
    expect(within(row('Foto')).getByText('1 Foto')).toBeInTheDocument();
  });
});
