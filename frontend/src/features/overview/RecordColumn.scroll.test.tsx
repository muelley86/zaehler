/** Die Spalte passt ins Fenster und rollt für sich, sonst ist das Formular weiter unten unerreichbar. */

import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { resetRecordFormsForTests } from '@/features/recording/formStore';
import { atPoint, mockServer, point } from '@/features/recording/roundTestSetup';
import { resetOfflineDbForTests } from '@/lib/offline/db';

import { WIDE, column, mockEntries, mockWidth, openOverview, row } from './columnTestSetup';
import { clearOverview } from './overviewStore';

let columnTop = 98;

beforeEach(() => {
  columnTop = 98;
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 0, 1, 12) });
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  vi.stubGlobal('innerHeight', 700);
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    () => new DOMRect(0, columnTop, 360, 1200),
  );
  globalThis.indexedDB = new IDBFactory();
  resetOfflineDbForTests();
  mockWidth(WIDE);
  mockServer([point(1, 'Allgemein'), point(2, 'Brunnen')]);
  mockEntries();
});
afterEach(() => {
  act(() => clearOverview());
  resetRecordFormsForTests();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.sessionStorage.clear();
  window.localStorage.clear();
});

it('endet 16 px über dem unteren Rand, am Seitenanfang wie weiter unten', async () => {
  openOverview();
  await atPoint('Allgemein');
  expect(column()).toHaveStyle({ maxHeight: '586px' });
  columnTop = -300;
  fireEvent.scroll(window);
  expect(column()).toHaveStyle({ maxHeight: '668px' });
});

it('folgt der Fensterhöhe', async () => {
  openOverview();
  await atPoint('Allgemein');
  vi.stubGlobal('innerHeight', 900);
  fireEvent(window, new Event('resize'));
  expect(column()).toHaveStyle({ maxHeight: '786px' });
});

it('beginnt bei jeder Messstelle oben', async () => {
  const { user } = openOverview();
  await atPoint('Allgemein');
  column().scrollTop = 400;
  await user.click(row('Brunnen'));
  await atPoint('Brunnen');
  expect(column().scrollTop).toBe(0);
});

it('hält „Speichern“ am unteren Rand der Spalte', async () => {
  openOverview();
  await atPoint('Allgemein');
  expect(column()).toHaveClass('overflow-y-auto');
  expect(screen.getByTestId('save-bar')).toHaveClass('[aside_&]:sticky');
});
