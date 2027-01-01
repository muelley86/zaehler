/** Dialog am Griff nach unten wegziehen (Handy). */

import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { Sheet } from './Sheet';

const onClose = vi.fn();
let now = 0;

function setup() {
  render(
    <Sheet open onClose={onClose} title="Bearbeiten">
      <p>Inhalt</p>
    </Sheet>,
  );
  return { panel: screen.getByRole('dialog'), handle: screen.getByTestId('sheet-handle') };
}

/** jsdom kennt keine Zeigerkoordinaten an `PointerEvent`, ein `MouseEvent` genügt. */
function pointer(target: Element, type: string, clientY: number, timeStamp: number) {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientY, button: 0 });
  Object.defineProperties(event, {
    pointerId: { value: 1 },
    timeStamp: { value: now + timeStamp },
  });
  fireEvent(target, event);
}

function drag(handle: Element, distance: number, duration: number, end = 'pointerup') {
  pointer(handle, 'pointerdown', 100, 0);
  pointer(handle, 'pointermove', 100 + distance / 2, duration / 2);
  pointer(handle, 'pointermove', 100 + distance, duration);
  pointer(handle, end, 100 + distance, duration);
}

describe('Sheet — wegziehen', () => {
  beforeEach(() => {
    onClose.mockReset();
    now += 10_000;
  });

  it('folgt dem Finger', () => {
    const { panel, handle } = setup();
    pointer(handle, 'pointerdown', 100, 0);
    pointer(handle, 'pointermove', 160, 300);
    expect(panel.style.transform).toBe('translateY(60px)');
  });

  it('schließt, wenn der Griff weit nach unten gezogen wird', () => {
    const { handle } = setup();
    drag(handle, 130, 1000);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('schließt bei schnellem Wischen auch auf kurzem Weg', () => {
    const { handle } = setup();
    drag(handle, 50, 50);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('erkennt den Wisch, auch wenn das Loslassen kurz nach der letzten Bewegung kommt', () => {
    const { handle } = setup();
    pointer(handle, 'pointerdown', 100, 0);
    pointer(handle, 'pointermove', 125, 20);
    pointer(handle, 'pointermove', 150, 40);
    pointer(handle, 'pointerup', 150, 46);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('schließt nicht bei einem schnellen Zucken', () => {
    const { handle } = setup();
    drag(handle, 20, 10);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('schließt nicht, wenn der Finger nach dem Wischen anhält', () => {
    const { handle } = setup();
    pointer(handle, 'pointerdown', 100, 0);
    pointer(handle, 'pointermove', 160, 50);
    pointer(handle, 'pointerup', 160, 1000);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('federt bei kurzem Zug zurück', () => {
    const { panel, handle } = setup();
    drag(handle, 40, 1000);
    expect(onClose).not.toHaveBeenCalled();
    expect(panel.style.transform).toBe('');
  });

  it('folgt nicht nach oben', () => {
    const { panel, handle } = setup();
    pointer(handle, 'pointerdown', 100, 0);
    pointer(handle, 'pointermove', 40, 300);
    expect(panel.style.transform).toBe('');
  });

  it('steht wieder an seinem Platz, wenn der Aufrufer offen lässt', () => {
    const { panel, handle } = setup();
    drag(handle, 130, 1000);
    expect(screen.getByRole('dialog')).toBe(panel);
    expect(panel.style.transform).toBe('');
  });

  it('bricht bei pointercancel ohne Schließen ab', () => {
    const { panel, handle } = setup();
    drag(handle, 130, 1000, 'pointercancel');
    expect(onClose).not.toHaveBeenCalled();
    expect(panel.style.transform).toBe('');
  });

  it('lässt sich am Rechner nicht wegziehen', () => {
    const original = window.matchMedia.bind(window);
    const spy = vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
      ...original(query),
      matches: query.includes('min-width'),
    }));
    const { panel, handle } = setup();
    drag(handle, 200, 100);
    expect(onClose).not.toHaveBeenCalled();
    expect(panel.style.transform).toBe('');
    spy.mockRestore();
  });

  it('beginnt auf dem Schließen-Knopf keinen Zug', () => {
    const { panel } = setup();
    drag(screen.getByRole('button', { name: 'Schließen' }), 130, 1000);
    expect(onClose).not.toHaveBeenCalled();
    expect(panel.style.transform).toBe('');
  });
});
