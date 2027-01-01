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

  it('hält die Stände je Verlaufseintrag auseinander, bis er geleert wird', () => {
    const other = { ...SNAPSHOT, query: 'andere' };
    saveReadingsListSnapshot('a', SNAPSHOT);
    saveReadingsListSnapshot('b', other);
    expect(readReadingsListSnapshot('a')).toBe(SNAPSHOT);
    expect(readReadingsListSnapshot('b')).toBe(other);
    expect(readReadingsListSnapshot('c')).toBeNull();
    clearReadingsListCache();
    expect(readReadingsListSnapshot('a')).toBeNull();
  });

  it('behält nur die zuletzt benutzten Stände', () => {
    for (const key of ['a', 'b', 'c', 'd', 'e']) saveReadingsListSnapshot(key, SNAPSHOT);
    saveReadingsListSnapshot('a', SNAPSHOT);
    saveReadingsListSnapshot('f', SNAPSHOT);
    expect(readReadingsListSnapshot('a')).toBe(SNAPSHOT);
    expect(readReadingsListSnapshot('b')).toBeNull();
  });
});
