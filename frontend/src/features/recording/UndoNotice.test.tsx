/** Meldung nach dem Speichern: Frist, Anhalten, Ergebnis von „Rückgängig“. */

import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import * as overviewStore from '@/features/overview/overviewStore';
import { resetOfflineDbForTests } from '@/lib/offline/db';
import { claimItem, enqueueGroup } from '@/lib/offline/outbox';
import { server } from '@/tests/server';

import type { SavedGroup } from './RecordPanel';
import { UndoNotice } from './UndoNotice';
import { READINGS_CHANGED_EVENT } from './useRecordData';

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

function show(saved = group(), message = '2 Stände gespeichert.') {
  const onUndone = vi.fn();
  const onExpire = vi.fn();
  const view = render(
    <main>
      <button type="button">davor</button>
      <UndoNotice group={saved} message={message} onUndone={onUndone} onExpire={onExpire} />
    </main>,
  );
  return { ...view, onUndone, onExpire };
}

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

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  globalThis.indexedDB = new IDBFactory();
  resetOfflineDbForTests();
  refresh = vi.spyOn(overviewStore, 'refreshOverview').mockResolvedValue();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('UndoNotice — Frist', () => {
  it('verschwindet nach 8 Sekunden', async () => {
    const { onExpire } = show();
    expect(screen.getByRole('status')).toHaveTextContent('2 Stände gespeichert.');
    await pass(7999);
    expect(onExpire).not.toHaveBeenCalled();
    await pass(1);
    expect(onExpire).toHaveBeenCalledTimes(1);
  });

  it('wartet, solange Zeiger oder Fokus darauf liegt', async () => {
    const { onExpire } = show();
    expect(document.activeElement).toBe(document.body);
    await pass(3000);
    fireEvent.pointerEnter(notice());
    await pass(60_000);
    act(() => undoButton().focus());
    fireEvent.pointerLeave(notice());
    await pass(60_000);
    expect(onExpire).not.toHaveBeenCalled();
    act(() => undoButton().blur());
    await pass(4999);
    expect(onExpire).not.toHaveBeenCalled();
    await pass(1);
    expect(onExpire).toHaveBeenCalledTimes(1);
  });

  it('läuft nach dem Anhalten mindestens noch 2 Sekunden', async () => {
    const { onExpire } = show();
    await pass(7500);
    fireEvent.pointerEnter(notice());
    fireEvent.pointerLeave(notice());
    await pass(1999);
    expect(onExpire).not.toHaveBeenCalled();
    await pass(1);
    expect(onExpire).toHaveBeenCalledTimes(1);
  });
});

describe('UndoNotice — Rückgängig', () => {
  it('Rückgängig löscht alle Stände der Gruppe', async () => {
    const deleted = mockDelete();
    const changed = vi.fn();
    window.addEventListener(READINGS_CHANGED_EVENT, changed);
    const saved = group();
    const { onUndone, onExpire } = show(saved);
    fireEvent.click(undoButton());
    await settled('Rückgängig gemacht.');
    window.removeEventListener(READINGS_CHANGED_EVENT, changed);

    expect(deleted).toEqual(['7', '8']);
    expect(onUndone.mock.calls).toEqual([[saved]]);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(changed).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Rückgängig' })).not.toBeInTheDocument();
    expect(screen.queryByText(/gespeichert/)).not.toBeInTheDocument();
    await pass(8000);
    expect(onExpire).toHaveBeenCalledTimes(1);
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
    const { onExpire } = show(group({ readingIds: [7] }));
    const button = undoButton();
    fireEvent.click(button);
    fireEvent.click(button);
    expect(button).toBeDisabled();
    await pass(60_000);
    expect(onExpire).not.toHaveBeenCalled();
    release();
    await settled('Rückgängig gemacht.');
    expect(calls).toBe(1);
  });

  it('teilweise gescheitert', async () => {
    mockDelete((id) => (id === '8' ? 403 : 204));
    const { onUndone, onExpire } = show();
    fireEvent.click(undoButton());
    await settled('1 von 2 Ständen ließ sich nicht löschen. Prüfe die Erfassungen.');
    expect(onUndone).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledTimes(1);
    await pass(60_000);
    expect(onExpire).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Hinweis schließen' }));
    expect(onExpire).toHaveBeenCalledTimes(1);
  });

  it.each([
    [[7, 8], '2 von 2 Ständen ließen sich nicht löschen. Prüfe die Erfassungen.'],
    [[7], 'Der Stand ließ sich nicht löschen. Prüfe die Erfassungen.'],
  ])('ganz gescheitert (%s): kein onUndone', async (readingIds, text) => {
    mockDelete(() => 403);
    const { onUndone } = show(group({ readingIds }));
    fireEvent.click(undoButton());
    await settled(text);
    expect(onUndone).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it('schon übertragen', async () => {
    const { itemIds } = await enqueueGroup({ userId: 1, readings: [READING], photos: [] });
    await claimItem(itemIds[0] ?? '');
    show(group({ readingIds: [], itemIds }));
    fireEvent.click(undoButton());
    await settled('Der Eintrag wird schon übertragen. Lösche ihn in den Erfassungen.');
  });

  it('Lieferung bekommt kein Rückgängig', () => {
    show(group({ readingIds: [], itemIds: [] }), '');
    expect(screen.queryByTestId('undo-notice')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Rückgängig' })).not.toBeInTheDocument();
  });

  it('der Fokus geht beim Löschen und Verschwinden nicht verloren', async () => {
    mockDelete();
    const { onExpire } = show();
    const before = screen.getByRole('button', { name: 'davor' });
    act(() => before.focus());
    act(() => undoButton().focus());
    fireEvent.click(undoButton());
    expect(notice()).toHaveFocus();
    await settled('Rückgängig gemacht.');
    await pass(8000);
    expect(onExpire).toHaveBeenCalledTimes(1);
    expect(before).toHaveFocus();
  });
});
