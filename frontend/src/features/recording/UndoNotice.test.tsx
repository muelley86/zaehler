/** Meldung nach dem Speichern: Frist, Anhalten, Ergebnis von „Rückgängig“. */

import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import * as overviewStore from '@/features/overview/overviewStore';
import { resetOfflineDbForTests } from '@/lib/offline/db';
import { claimItem, completeItem, enqueueGroup, listItems } from '@/lib/offline/outbox';
import { server } from '@/tests/server';

import * as formStore from './formStore';
import type { SavedGroup } from './RecordPanel';
import { UndoNotices } from './UndoNotice';
import { READINGS_CHANGED_EVENT } from './useRecordData';
import { useUndoNotices } from './useUndoNotices';

vi.mock('@/features/auth/auth-context', () => ({
  useAuth: () => ({ me: { id: 1 } }),
}));

const group = (patch: Partial<SavedGroup> = {}): SavedGroup => ({
  mpId: 1,
  mpName: 'Haus',
  readingIds: [7, 8],
  itemIds: [],
  ...patch,
});

const READING = {
  registerId: 12,
  mpName: 'Haus',
  registerLabel: 'Bezug',
  registerUnit: 'kWh',
  obisCode: '1.8.0',
  value: '100.5',
  readingAt: '2026-07-10T18:00:00Z',
  note: null,
};

/** Seite im Kleinen: ein Knopf speichert, darunter die Meldungen. */
function Page({ saved, message }: { saved: SavedGroup; message: string }) {
  const notices = useUndoNotices();
  return (
    <main>
      <button type="button">davor</button>
      <button type="button" onClick={() => notices.onSaved(saved, message)}>
        merken
      </button>
      <UndoNotices {...notices} />
    </main>
  );
}

function show(saved = group(), message = '2 Stände gespeichert.') {
  const view = render(<Page saved={saved} message={message} />);
  fireEvent.click(screen.getByRole('button', { name: 'merken' }));
  return view;
}

/** Speichert erst Stände, dann eine Lieferung. */
function Delivery() {
  const notices = useUndoNotices();
  return (
    <main>
      <button type="button" onClick={() => notices.onSaved(group(), '2 Stände gespeichert.')}>
        merken
      </button>
      <button
        type="button"
        onClick={() => notices.onSaved(group({ readingIds: [], itemIds: [] }), '')}
      >
        liefern
      </button>
      <UndoNotices {...notices} />
    </main>
  );
}

const gone = () => expect(screen.queryByTestId('undo-notice')).not.toBeInTheDocument();
const there = () => expect(screen.getByTestId('undo-notice')).toBeInTheDocument();

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const undoButton = () => screen.getByRole('button', { name: 'Rückgängig' });
const notice = () => screen.getByTestId('undo-notice');

/** Echte Antworten brauchen echte Durchläufe; die Frist bleibt falsch. */
const settled = (text: string | RegExp) => vi.waitFor(() => screen.getByText(text));

function mockDelete(status: (id: string) => number = () => 204) {
  const deleted: string[] = [];
  server.use(
    http.delete('/api/v1/readings/:id', ({ params }) => {
      const id = String(params['id']);
      deleted.push(id);
      const code = status(id);
      return code === 204
        ? new HttpResponse(null, { status: 204 })
        : HttpResponse.json({ title: 'x', status: code }, { status: code });
    }),
  );
  return deleted;
}

let refresh: ReturnType<typeof vi.spyOn>;
let forget: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  globalThis.indexedDB = new IDBFactory();
  resetOfflineDbForTests();
  refresh = vi.spyOn(overviewStore, 'refreshOverview').mockResolvedValue();
  forget = vi.spyOn(formStore, 'forgetReport');
  formStore.resetRecordFormsForTests();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('UndoNotice — Frist', () => {
  it('verschwindet nach 8 Sekunden', async () => {
    show();
    expect(screen.getByRole('status')).toHaveTextContent('2 Stände gespeichert.');
    await pass(7999);
    there();
    await pass(1);
    gone();
  });

  it('wartet, solange Zeiger oder Fokus darauf liegt', async () => {
    show();
    expect(document.activeElement).toBe(document.body);
    await pass(3000);
    fireEvent.pointerEnter(notice());
    await pass(60_000);
    act(() => undoButton().focus());
    fireEvent.pointerLeave(notice());
    await pass(60_000);
    there();
    act(() => undoButton().blur());
    await pass(4999);
    there();
    await pass(1);
    gone();
  });

  it('läuft nach dem Anhalten mindestens noch 2 Sekunden', async () => {
    show();
    await pass(7500);
    fireEvent.pointerEnter(notice());
    fireEvent.pointerLeave(notice());
    await pass(1999);
    there();
    await pass(1);
    gone();
  });
});

describe('UndoNotice — Rückgängig', () => {
  it('Rückgängig löscht alle Stände der Gruppe', async () => {
    const deleted = mockDelete();
    const changed = vi.fn();
    window.addEventListener(READINGS_CHANGED_EVENT, changed);
    show();
    fireEvent.click(undoButton());
    await settled('Rückgängig gemacht.');
    window.removeEventListener(READINGS_CHANGED_EVENT, changed);

    expect(deleted).toEqual(['7', '8']);
    expect(forget).toHaveBeenCalledTimes(1);
    expect(forget).toHaveBeenCalledWith({ userId: 1, mpId: 1 });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(changed).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Rückgängig' })).not.toBeInTheDocument();
    expect(screen.queryByText(/gespeichert/)).not.toBeInTheDocument();
    await pass(8000);
    gone();
  });

  it('während des Löschens gesperrt und ohne Frist', async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let calls = 0;
    server.use(
      http.delete('/api/v1/readings/:id', async () => {
        calls += 1;
        await held;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    show(group({ readingIds: [7] }));
    const button = undoButton();
    fireEvent.click(button);
    fireEvent.click(button);
    expect(button).toBeDisabled();
    await pass(60_000);
    there();
    release();
    await settled('Rückgängig gemacht.');
    expect(calls).toBe(1);
  });

  it('teilweise gescheitert: bleibt bis zum Schließen, Foto-Hinweis bleibt', async () => {
    mockDelete((id) => (id === '8' ? 403 : 204));
    show();
    fireEvent.click(undoButton());
    await settled('1 von 2 Ständen ließ sich nicht löschen. Prüfe die Erfassungen.');
    // Der Fehler steht ganz da, auch bei offener Tastatur.
    expect(screen.getByTestId('undo-result')).not.toHaveClass('keyboard:truncate');
    expect(screen.getByTestId('undo-notice')).not.toHaveClass('keyboard:h-12');
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(forget).not.toHaveBeenCalled();
    await pass(60_000);
    there();
    fireEvent.click(screen.getByRole('button', { name: 'Hinweis schließen' }));
    gone();
  });

  it.each([
    [[7, 8], '2 von 2 Ständen ließen sich nicht löschen. Prüfe die Erfassungen.'],
    [[7], 'Der Stand ließ sich nicht löschen. Prüfe die Erfassungen.'],
  ])('ganz gescheitert (%s): nichts neu laden', async (readingIds, text) => {
    mockDelete(() => 403);
    show(group({ readingIds }));
    fireEvent.click(undoButton());
    await settled(text);
    expect(forget).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  /** Reiht Stände ein und beansprucht die ersten `claimed`, als würden sie gesendet. */
  async function queued(count: number, claimed: number) {
    const readings = Array.from({ length: count }, (_, i) => ({ ...READING, registerId: i + 1 }));
    const { itemIds } = await enqueueGroup({ userId: 1, readings, photos: [] });
    for (const id of itemIds.slice(0, claimed)) await claimItem(id);
    return itemIds;
  }

  it.each([
    [
      1,
      1,
      'Der Eintrag wurde schon gesendet und wartet unter „Synchronisierung“. Verwirf ihn dort und prüfe die Erfassungen.',
    ],
    [
      2,
      2,
      'Die Einträge wurden schon gesendet und warten unter „Synchronisierung“. Verwirf sie dort und prüfe die Erfassungen.',
    ],
    [
      2,
      1,
      '1 von 2 Ständen ließ sich nicht löschen. Prüfe „Synchronisierung“ und die Erfassungen.',
    ],
    [
      3,
      2,
      '2 von 3 Ständen ließen sich nicht löschen. Prüfe „Synchronisierung“ und die Erfassungen.',
    ],
  ])('%s offline, davon %s schon gesendet und noch wartend', async (count, claimed, text) => {
    const itemIds = await queued(count, claimed);
    show(group({ readingIds: [], itemIds }));
    fireEvent.click(undoButton());
    await settled(text);
  });

  it.each([
    [1, 'Der Eintrag ist schon übertragen. Lösche ihn in den Erfassungen.'],
    [2, 'Die Einträge sind schon übertragen. Lösche sie in den Erfassungen.'],
  ])('%s offline, inzwischen übertragen', async (count, text) => {
    const itemIds = await queued(count, count);
    for (const id of itemIds) await completeItem(id);
    show(group({ readingIds: [], itemIds }));
    fireEvent.click(undoButton());
    await settled(text);
  });

  /** Ein Eintrag, dessen Senden abbrach, dahinter `unsent` nie gesendete. */
  async function interrupted(unsent: number) {
    const readings = Array.from({ length: unsent + 1 }, (_, i) => ({
      ...READING,
      registerId: i + 1,
      ...(i === 0 ? { maybeArrived: true } : {}),
    }));
    return (await enqueueGroup({ userId: 1, readings, photos: [] })).itemIds;
  }

  it.each([0, 1])(
    'das Senden brach ab: entfernt, sagt, dass der Stand angekommen sein kann, und bleibt stehen (%s weitere)',
    async (unsent) => {
      const itemIds = await interrupted(unsent);
      show(group({ readingIds: [], itemIds }));
      fireEvent.click(undoButton());
      await settled(
        'Aus der Warteschlange entfernt. Die Verbindung brach beim Senden ab: Prüfe in den Erfassungen, ob der Stand schon angekommen ist.',
      );
      expect(screen.queryByText('Rückgängig gemacht.')).not.toBeInTheDocument();
      expect(await listItems(1)).toHaveLength(0);
      expect(refresh).toHaveBeenCalledTimes(1);
      await pass(60_000);
      there();
      fireEvent.click(screen.getByRole('button', { name: 'Hinweis schließen' }));
      gone();
    },
  );

  it('das Senden brach ab, und ein Stand am Server ließ sich nicht löschen: nennt beides', async () => {
    mockDelete(() => 403);
    const itemIds = await interrupted(0);
    show(group({ readingIds: [7], itemIds }));
    fireEvent.click(undoButton());
    await settled(
      '1 von 2 Ständen ließ sich nicht löschen. Prüfe die Erfassungen, auch ob ein entfernter Stand doch angekommen ist.',
    );
  });

  it('ein Fehlschlag übersteht auch eine Lieferung', async () => {
    mockDelete(() => 403);
    render(<Delivery />);
    fireEvent.click(screen.getByRole('button', { name: 'merken' }));
    fireEvent.click(undoButton());
    await settled(/ließen sich nicht löschen/);
    fireEvent.click(screen.getByRole('button', { name: 'liefern' }));
    expect(screen.getByText(/ließen sich nicht löschen/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Hinweis schließen' }));
    gone();
  });

  it('Lieferung bekommt kein Rückgängig', () => {
    show(group({ readingIds: [], itemIds: [] }), '');
    expect(screen.queryByTestId('undo-notice')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Rückgängig' })).not.toBeInTheDocument();
  });

  it('nennt die Messstelle einzeilig, mit vollem Namen im Text', () => {
    const mpName = 'Wärmepumpe im Nebengebäude hinter der großen Scheune';
    show(group({ mpName }));
    const name = screen.getByText(mpName);
    expect(name).toHaveClass('truncate');
    expect(screen.getByRole('status')).toContainElement(name);
  });

  it('bei offener Tastatur eine Zeile von 48 px, die Messstelle nur für Vorleseprogramme', () => {
    show();
    expect(screen.getByTestId('undo-notice')).toHaveClass('keyboard:h-12', 'keyboard:py-0');
    expect(screen.getByText('Haus')).toHaveClass('keyboard:sr-only');
    expect(screen.getByTestId('record-success')).toHaveClass('keyboard:truncate');
  });

  it('der Statusbereich steht schon vor der ersten Meldung da, ohne Abstand', () => {
    render(<Page saved={group()} message="x" />);
    const region = screen.getByRole('status');
    expect(region).toBeEmptyDOMElement();
    expect(region).not.toHaveClass('md:mt-3');
    fireEvent.click(screen.getByRole('button', { name: 'merken' }));
    expect(region).toHaveClass('md:mt-3');
  });

  it('der Fokus geht beim Löschen und Verschwinden nicht verloren', async () => {
    mockDelete();
    show();
    const before = screen.getByRole('button', { name: 'davor' });
    act(() => before.focus());
    act(() => undoButton().focus());
    fireEvent.click(undoButton());
    expect(notice()).toHaveFocus();
    await settled('Rückgängig gemacht.');
    await pass(8000);
    gone();
    expect(before).toHaveFocus();
  });
});
