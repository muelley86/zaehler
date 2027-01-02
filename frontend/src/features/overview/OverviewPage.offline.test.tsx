/** Übersicht ohne Verbindung: Stammdaten-Abbild und noch nicht übertragene Stände. */

import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { act, fireEvent, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { readRound } from '@/features/recording/round';
import { getOfflineDb, resetOfflineDbForTests } from '@/lib/offline/db';
import { enqueueGroup } from '@/lib/offline/outbox';
import { server } from '@/tests/server';

import { renderOverview } from './overviewTestSetup';
import { clearOverview } from './overviewStore';
import { mockDesktop } from './testSetup';
import { snapshot, snapshotPoint } from './testSnapshot';

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2027-01-15T12:00'), toFake: ['Date'] });
  globalThis.indexedDB = new IDBFactory();
  resetOfflineDbForTests();
  server.use(http.get('/api/v1/dashboard', () => HttpResponse.error()));
});

afterEach(() => {
  act(() => clearOverview());
  vi.restoreAllMocks();
  vi.useRealTimers();
  window.sessionStorage.clear();
});

const lead = (name: string) => screen.findByRole('region', { name });

describe('Offline', () => {
  const putSnapshot = async () => {
    const points = [snapshotPoint(3, [31]), snapshotPoint(4, [41])];
    await (await getOfflineDb()).put('master-data', snapshot(points));
  };

  it.each([false, true])(
    'ohne Verbräuche: Fällige und Rundgang gehen (breit: %s)',
    async (wide) => {
      if (wide) mockDesktop();
      await putSnapshot();
      renderOverview('recorder');
      await lead('2 Zähler sind fällig');
      expect(screen.getByRole('link', { name: /^(Strom )?Messstelle 3/ })).toHaveAttribute(
        'href',
        '/erfassen?mp=3',
      );
      const hint = screen.queryByText(/keine Monatswerte/);
      if (wide) expect(hint).toBeInTheDocument();
      else expect(hint).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Rundgang starten' }));
      expect(readRound(1)?.order).toEqual([3, 4]);
    },
  );

  it('offline erfasster Zähler ist nicht mehr fällig', async () => {
    await putSnapshot();
    await enqueueGroup({
      userId: 1,
      readings: [
        {
          registerId: 31,
          mpName: 'Messstelle 3',
          registerLabel: 'Bezug',
          registerUnit: 'kWh',
          obisCode: '1.8.0',
          value: '10',
          readingAt: '2027-01-15T10:00:00Z',
          note: null,
        },
      ],
      photos: [],
    });
    renderOverview('recorder');
    await lead('1 Zähler ist fällig');
    expect(screen.getByRole('link', { name: /Messstelle 3/ })).toHaveTextContent(
      /Zuletzt 15\.01\.2027/,
    );
  });
});
