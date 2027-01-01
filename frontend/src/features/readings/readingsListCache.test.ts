import { afterEach, describe, expect, it } from 'vitest';

import {
  clearReadingsListCache,
  readReadingsListSnapshot,
  saveReadingsListSnapshot,
  type ReadingsListSnapshot,
} from './readingsListCache';

const SNAPSHOT: ReadingsListSnapshot = {
  query: 'limit=50',
  entries: [],
  total: 0,
  nextCursor: null,
  servedAt: null,
  fromCache: false,
  points: [],
  filters: {
    location: new Set(),
    type: new Set(),
    mp: new Set([1]),
    obis: new Set(),
    kind: new Set(),
    search: 'haus',
  },
};

describe('readingsListCache', () => {
  afterEach(clearReadingsListCache);

  it('merkt sich genau den letzten Stand, bis er geleert wird', () => {
    expect(readReadingsListSnapshot()).toBeNull();
    saveReadingsListSnapshot({ ...SNAPSHOT, query: 'alt' });
    saveReadingsListSnapshot(SNAPSHOT);
    expect(readReadingsListSnapshot()).toBe(SNAPSHOT);
    clearReadingsListCache();
    expect(readReadingsListSnapshot()).toBeNull();
  });
});
