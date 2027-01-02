/** Spalte ab 1200 px: Auswahl, Speichern und Weitergehen, Angaben darunter, Rollen. */

import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { act, screen, waitFor, within } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';

import { resetRecordFormsForTests } from '@/features/recording/formStore';
import { readRound, startRound, writeRound } from '@/features/recording/round';
import {
  RECENT,
  address,
  atPoint,
  button,
  field,
  mockServer,
  point,
} from '@/features/recording/roundTestSetup';
import { resetOfflineDbForTests } from '@/lib/offline/db';
import { server } from '@/tests/server';

import { WIDE, column, mockEntries, mockWidth, openOverview } from './columnTestSetup';
import * as cells from './MonthTableCells';
import { clearOverview, refreshOverview } from './overviewStore';

const SAVE_ON = 'Speichern und weiter';
const points = () => [
  point(1, 'Allgemein', { last_reading_at: RECENT }),
  point(2, 'Brunnen'),
  point(3, 'Carport'),
  point(4, 'Dach'),
];
const row = (name: string) =>
  within(screen.getByRole('table', { name: /Messstelle und Monat/ })).getByRole('link', { name });
const allRows = () =>
  within(screen.getByRole('table', { name: /Messstelle und Monat/ }))
    .getAllByRole('link')
    .map((l) => l.textContent);

let scrollTo: MockInstance<typeof window.scrollTo>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 0, 1, 12) });
  scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  globalThis.indexedDB = new IDBFactory();
  resetOfflineDbForTests();
  mockWidth(WIDE);
  mockServer(points());
  mockEntries();
});
afterEach(() => {
  act(() => clearOverview());
  resetRecordFormsForTests();
  vi.useRealTimers();
  vi.restoreAllMocks();
  window.sessionStorage.clear();
  window.localStorage.clear();
});

async function save(user: UserEvent, label = SAVE_ON): Promise<void> {
  await user.type(field(), '5');
  await user.click(button(label));
}
async function filterPoint(user: UserEvent, option: string): Promise<void> {
  await user.click(screen.getByRole('button', { name: 'Messstellen' }));
  await user.click(await screen.findByRole('checkbox', { name: option }));
  await user.keyboard('{Escape}');
}

describe('Auswahl', () => {
  it('wählt die erste fällige Messstelle, ohne die Adresse zu ändern', async () => {
    openOverview();
    await atPoint('Brunnen');
    expect(address()).toBe('/');
    expect(row('Brunnen')).toHaveAttribute('aria-current', 'true');
    expect(screen.getAllByTestId('save-bar')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /Rundgang/ })).toBeNull();
  });

  it('ohne fällige die erste', async () => {
    mockServer(points().map((mp) => ({ ...mp, last_reading_at: RECENT })));
    openOverview();
    await atPoint('Allgemein');
    expect(button('Speichern')).toBeInTheDocument();
  });

  it('eine unbekannte Messstelle in der Adresse: Vorwahl mit Hinweis', async () => {
    const { user } = openOverview('/?mp=99');
    await atPoint('Brunnen');
    expect(address()).toBe('/?mp=99');
    expect(screen.getByTestId('record-param-warning')).toHaveTextContent('ID 99');
    await user.click(button('OK, Hinweis schließen'));
    expect(screen.queryByTestId('record-param-warning')).toBeNull();
    expect(address()).toBe('/');
  });

  it('Zeile anklicken setzt ?mp= mit replace, ohne Scrollen; der Fokus bleibt in der Tabelle', async () => {
    const { user } = openOverview('/?mp=2');
    await atPoint('Brunnen');
    scrollTo.mockClear();
    await user.click(row('Dach'));
    await atPoint('Dach');
    expect(address()).toBe('/?mp=4');
    expect(row('Dach')).toHaveFocus();
    expect(scrollTo).not.toHaveBeenCalled();
    // Nur ein Schritt zurück bis zum Anfang: Der Eintrag wurde ersetzt.
    await user.click(button('test-zurück'));
    await waitFor(() => expect(address()).toBe('/'));
  });

  it('Enter auf einer Zeile führt ins Formular, auch wenn sie schon gewählt ist', async () => {
    const { user } = openOverview();
    await atPoint('Brunnen');
    act(() => row('Dach').focus());
    await user.keyboard('{Enter}');
    await atPoint('Dach');
    await waitFor(() => expect(field()).toHaveFocus());
    act(() => row('Dach').focus());
    await user.keyboard('{Enter}');
    expect(field()).toHaveFocus();
  });

  it('die Lücke bringt ihren Monat mit', async () => {
    const { user } = openOverview();
    await atPoint('Brunnen');
    await user.click(screen.getByRole('link', { name: 'Stand für Dach nachtragen' }));
    await atPoint('Dach');
    expect(address()).toBe('/?mp=4&monat=2026-12');
    expect(button('Stand vom 31.12.')).toBeInTheDocument();
  });

  it('Tippen zeichnet die Tabelle nicht neu', async () => {
    const drawn = vi.spyOn(cells, 'GapBand');
    const { user } = openOverview();
    await atPoint('Brunnen');
    await screen.findByText('Noch keine Ablesung.');
    expect(drawn).toHaveBeenCalled();
    drawn.mockClear();
    await user.type(field(), '12345');
    expect(field()).toHaveValue('12345');
    expect(drawn).not.toHaveBeenCalled();
  });

  it('die Vorwahl bleibt stehen, wenn jemand anderes den Zähler abliest', async () => {
    const state = mockServer(points());
    openOverview();
    await atPoint('Brunnen');
    state.lastAt.set(2, RECENT);
    await act(() => refreshOverview());
    await screen.findByRole('region', { name: '2 Zähler sind fällig' });
    await atPoint('Brunnen');
  });
});

describe('Filter', () => {
  it('blendet die gewählte Messstelle aus: Auswahl springt auf die erste sichtbare', async () => {
    const { user } = openOverview('/?mp=2');
    await atPoint('Brunnen');
    await filterPoint(user, 'Dach');
    await atPoint('Dach');
    expect(address()).toBe('/?mp=4');
  });

  it('mit ungesicherter Eingabe bleibt die Spalte und sagt es', async () => {
    const { user } = openOverview('/?mp=2');
    await atPoint('Brunnen');
    await user.type(field(), '5');
    await filterPoint(user, 'Dach');
    expect(screen.getByText(/nicht in der gefilterten Auswahl/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Brunnen' })).toBeInTheDocument();
    expect(field()).toHaveValue('5');
    expect(address()).toBe('/?mp=2');
  });

  it('„Nur fällige“ verlässt einen nicht fälligen Zähler', async () => {
    const { user } = openOverview('/?mp=1');
    await atPoint('Allgemein');
    await user.click(button('Nur fällige'));
    await atPoint('Brunnen');
  });

  it('ein Link auf eine ausgeblendete Messstelle öffnet genau sie', async () => {
    window.localStorage.setItem('filters.remember', '1');
    window.sessionStorage.setItem('filters.dashboard.measuringPoint', '[4]');
    openOverview('/?mp=2');
    await atPoint('Brunnen');
    expect(screen.getByText(/nicht in der gefilterten Auswahl/)).toBeInTheDocument();
    expect(address()).toBe('/?mp=2');
  });
});

describe('Speichern', () => {
  it('eines fälligen Zählers wählt den nächsten fälligen, mit Fokus im ersten Feld', async () => {
    const { user } = openOverview('/?mp=3');
    await atPoint('Carport');
    await save(user);
    await atPoint('Dach');
    await waitFor(() => expect(field()).toHaveFocus());
    expect(address()).toBe('/?mp=4');
    await save(user);
    // Am Ende wieder von vorn.
    await atPoint('Brunnen');
  });

  it('auch wenn die Übersicht das Gespeicherte noch nicht kennt, kommt es nicht wieder', async () => {
    const { user } = openOverview('/?mp=3');
    await atPoint('Carport');
    server.use(http.get('/api/v1/dashboard', () => new Promise<Response>(() => {})));
    await save(user);
    await atPoint('Dach');
    await save(user);
    await atPoint('Brunnen');
    expect(button('Speichern')).toBeInTheDocument();
    await save(user, 'Speichern');
    expect(await screen.findByText('Alles abgelesen')).toBeInTheDocument();
    expect(address()).toBe('/?mp=2');
  });

  it('der letzte bleibt stehen, die Spalte sagt „Alles abgelesen“', async () => {
    mockServer([point(1, 'Allgemein', { last_reading_at: RECENT }), point(2, 'Brunnen')]);
    const { user } = openOverview();
    await atPoint('Brunnen');
    await save(user, 'Speichern');
    expect(await within(column()).findByText('Alles abgelesen')).toBeInTheDocument();
    await atPoint('Brunnen');
  });

  it('eines nicht fälligen bleibt, der Knopf heißt dann nur „Speichern“', async () => {
    const { user } = openOverview('/?mp=1');
    await atPoint('Allgemein');
    await save(user, 'Speichern');
    await screen.findByTestId('undo-notice');
    expect(address()).toBe('/?mp=1');
    await atPoint('Allgemein');
  });

  it('unter „Nur fällige“ verschwindet die Zeile, es geht zum nächsten', async () => {
    const { user } = openOverview();
    await atPoint('Brunnen');
    await user.click(button('Nur fällige'));
    await save(user);
    await atPoint('Carport');
    await waitFor(() => expect(allRows()).not.toContain('Brunnen'));
    await atPoint('Carport');
  });

  it('„Rückgängig“ macht ihn wieder fällig, ohne dass die Auswahl springt', async () => {
    writeRound(1, startRound([2, 3]));
    const { user } = openOverview();
    await atPoint('Brunnen');
    await save(user);
    await atPoint('Carport');
    await screen.findByRole('region', { name: '2 Zähler sind fällig' });
    expect(readRound(1)?.status).toEqual({ 2: 'saved', 3: 'open' });
    await user.click(button('Rückgängig'));
    await screen.findByRole('region', { name: '3 Zähler sind fällig' });
    expect(readRound(1)?.status).toEqual({ 2: 'open', 3: 'open' });
    await atPoint('Carport');
  });

  it('zwei Register nacheinander gesichert: geht weiter, auch wenn die Übersicht ihn schon kennt', async () => {
    const warned = [
      () => HttpResponse.json({ id: 1 }, { status: 201 }),
      () =>
        HttpResponse.json(
          {
            title: 'Warnung',
            detail: 'Kleiner',
            status: 400,
            acknowledge_field: 'acknowledge_warnings',
          },
          { status: 400 },
        ),
    ];
    const state = mockServer(points());
    const two = point(2, 'Brunnen');
    const registers = two.physical_meters[0]!.registers;
    state.points = state.points.map((mp) =>
      mp.id === 2
        ? {
            ...two,
            physical_meters: [
              {
                ...two.physical_meters[0]!,
                registers: [...registers, { ...registers[0]!, id: 21, label: 'Nacht' }],
              },
            ],
          }
        : mp,
    );
    const { user } = openOverview();
    await atPoint('Brunnen');
    server.use(
      http.post('/api/v1/readings', () => {
        state.lastAt.set(2, new Date().toISOString());
        return (warned.shift() ?? (() => HttpResponse.json({ id: 2 }, { status: 201 })))();
      }),
    );
    await user.type(field(), '5');
    await user.type(screen.getByRole('textbox', { name: /^Nacht/ }), '6');
    await user.click(button(SAVE_ON));
    await screen.findByRole('button', { name: 'Trotzdem speichern' });
    // Die Übersicht kennt den ersten Stand; am zweiten wartet noch ein Wert.
    await waitFor(() =>
      expect(screen.queryByRole('link', { name: 'Stand für Brunnen nachtragen' })).toBeNull(),
    );
    await atPoint('Brunnen');
    await user.click(button('Trotzdem speichern'));
    await atPoint('Carport');
  });
});

describe('Lieferung', () => {
  const tank = () => {
    const mp = point(2, 'Brunnen');
    const [meter] = mp.physical_meters;
    const registers = meter!.registers.map((r) => ({ ...r, accepts_deliveries: true }));
    return { ...mp, physical_meters: [{ ...meter!, registers }] };
  };
  beforeEach(() => {
    mockServer([tank(), point(3, 'Carport')]);
    server.use(
      http.post('/api/v1/registers/:id/deliveries', () =>
        HttpResponse.json({ id: 1, amount: '500', delivery_at: RECENT }, { status: 201 }),
      ),
    );
  });

  it('führt nicht weiter', async () => {
    const { user } = openOverview();
    await atPoint('Brunnen');
    await user.click(button('Lieferung'));
    await user.type(screen.getByRole('textbox', { name: /^Menge/ }), '500');
    await user.click(button('Lieferung speichern'));
    expect(await screen.findByText(/^Lieferung gespeichert/)).toBeInTheDocument();
    await atPoint('Brunnen');
  });

  it('eine angefangene hält die Auswahl beim Filtern', async () => {
    const { user } = openOverview();
    await atPoint('Brunnen');
    await user.click(button('Lieferung'));
    await user.type(screen.getByRole('textbox', { name: /^Menge/ }), '500');
    await filterPoint(user, 'Carport');
    expect(screen.getByText(/nicht in der gefilterten Auswahl/)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /^Menge/ })).toHaveValue('500');
  });
});
