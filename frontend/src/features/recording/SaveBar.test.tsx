import { render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { SaveBar } from './SaveBar';

afterEach(() => vi.unstubAllGlobals());

it('nennt der Meldung darüber die eigene Höhe und räumt sie wieder weg', () => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private readonly notify: () => void) {}
      observe = () => this.notify();
      disconnect = () => {};
    },
  );
  const root = document.documentElement;
  const { unmount } = render(<SaveBar busy={false} disabled={false} error={null} success={null} />);
  expect(root.style.getPropertyValue('--save-bar')).toBe('0px');
  unmount();
  expect(root.style.getPropertyValue('--save-bar')).toBe('');
});
