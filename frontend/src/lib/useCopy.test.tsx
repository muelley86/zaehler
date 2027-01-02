import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';

import { useCopy } from './useCopy';

function setClipboard(value: unknown): void {
  Object.defineProperty(navigator, 'clipboard', { value, configurable: true });
}

function setExecCommand(run: () => boolean): void {
  Object.defineProperty(document, 'execCommand', { value: run, configurable: true });
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  setClipboard(undefined);
});

it('meldet Erfolg und vergisst ihn nach kurzer Zeit', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  setClipboard({ writeText });
  const { result } = renderHook(() => useCopy());
  await act(() => result.current.copy('700'));
  expect(writeText).toHaveBeenCalledWith('700');
  expect(result.current.state).toBe('copied');
  act(() => {
    vi.advanceTimersByTime(3000);
  });
  expect(result.current.state).toBe('idle');
});

it('kopiert ohne HTTPS über den alten Weg (dort fehlt navigator.clipboard)', async () => {
  setClipboard(undefined);
  let copied = '';
  setExecCommand(() => {
    const field = document.activeElement;
    copied = field instanceof HTMLTextAreaElement ? field.value : '';
    return true;
  });
  const { result } = renderHook(() => useCopy());
  await act(() => result.current.copy('700'));
  expect(copied).toBe('700');
  expect(result.current.state).toBe('copied');
  expect(document.querySelector('textarea')).toBeNull();
});

it('meldet, wenn nichts kopiert wurde', async () => {
  setClipboard({ writeText: vi.fn().mockRejectedValue(new Error('verboten')) });
  setExecCommand(() => false);
  const { result } = renderHook(() => useCopy());
  await act(() => result.current.copy('700'));
  expect(result.current.state).toBe('failed');
});
