import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { api } from '@/lib/api';
import { resetOfflineDbForTests } from '@/lib/offline/db';
import { listItems } from '@/lib/offline/outbox';
import type { MeasuringPointRead, RegisterRead } from '@/lib/types';
import { server } from '@/tests/server';

import { clearRecordForms, editForm, readForm, resetRecordFormsForTests } from './formStore';
import { submitForm } from './saveForm';

const KEY = { userId: 1, mpId: 10 };
const register = (id: number): RegisterRead => ({
  id,
  obis_code: '1.8.0',
  label: `Register ${id}`,
  unit: 'kWh',
  is_active: true,
  max_value: '0',
  accepts_deliveries: false,
});
// Nur `id` und `name` werden beim Speichern gelesen.
const mp = { id: 10, name: 'Strom' } as unknown as MeasuringPointRead;
const submit = () =>
  submitForm({ userId: 1, mp, registers: [register(1), register(2)], states: new Map() });

/** Der erste POST wartet auf `answer`; weitere werden sofort gespeichert. */
function holdFirstPost() {
  const posted: number[] = [];
  let answer: (response: Response) => void = () => {};
  const first = new Promise<Response>((resolve) => (answer = resolve));
  server.use(
    http.post('/api/v1/readings', async ({ request }) => {
      posted.push(((await request.json()) as { register_id: number }).register_id);
      return posted.length === 1 ? first : HttpResponse.json({ id: 2 }, { status: 201 });
    }),
  );
  return { posted, answer: (response: Response) => answer(response) };
}

const created = () => HttpResponse.json({ id: 1 }, { status: 201 });
const warning = () =>
  HttpResponse.json(
    { title: 'Plausibilität', status: 400, acknowledge_field: 'acknowledge_warnings' },
    { status: 400 },
  );

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  resetOfflineDbForTests();
  sessionStorage.clear();
  resetRecordFormsForTests();
});
afterEach(() => vi.restoreAllMocks());

describe('submitForm — Abmelden während des ersten POST', () => {
  it.each([
    ['gespeichert', created],
    ['Netz weg', () => HttpResponse.error()],
    ['Warnung', warning],
  ])(
    'kein zweiter POST, kein Foto, keine Rückfrage, nichts eingereiht: %s',
    async (_name, reply) => {
      const { posted, answer } = holdFirstPost();
      const upload = vi.spyOn(api, 'upload').mockResolvedValue({});
      const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
      editForm(KEY, () => ({
        values: { 1: '10', 2: '20' },
        photos: [new File(['x'], 'z.jpg', { type: 'image/jpeg' })],
      }));
      const done = submit();
      await vi.waitFor(() => expect(posted).toEqual([1]));

      clearRecordForms(1);
      answer(reply());
      await done;

      expect(posted).toEqual([1]);
      expect(upload).not.toHaveBeenCalled();
      expect(confirm).not.toHaveBeenCalled();
      expect(await listItems(1)).toEqual([]);
    },
  );

  it('das alte Speichern ändert ein danach neu geöffnetes Formular nicht', async () => {
    const { posted, answer } = holdFirstPost();
    editForm(KEY, () => ({ values: { 1: '10' } }));
    const done = submit();
    await vi.waitFor(() => expect(posted).toEqual([1]));
    clearRecordForms(1);
    editForm(KEY, () => ({ values: { 1: '10' }, note: 'neu' }));
    const before = readForm(KEY);

    answer(created());
    await done;

    expect(readForm(KEY)).toBe(before);
  });
});
