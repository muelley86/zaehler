import { useEffect } from 'react';

/** Kleinere Unterschiede sind die Adressleiste des Browsers, nicht die Tastatur. */
const MIN_KEYBOARD_PX = 150;
/** Felder, die keine Bildschirmtastatur öffnen. */
const NO_KEYBOARD = new Set(['button', 'checkbox', 'file', 'radio', 'range', 'reset', 'submit']);

function opensKeyboard(element: Element | null): boolean {
  if (element instanceof HTMLInputElement) return !NO_KEYBOARD.has(element.type);
  return element instanceof HTMLTextAreaElement;
}

/**
 * Höhe, an deren Unterkante feste Leisten sitzen. In der installierten App meldet iOS
 * `innerHeight` beim Aufklappen der Tastatur kurz zu klein und danach kein Ereignis mehr;
 * `clientHeight` bleibt stabil. Mit eingeklappter Adressleiste ist umgekehrt `innerHeight` richtig.
 */
const layoutHeight = (): number =>
  Math.max(window.innerHeight, document.documentElement.clientHeight);

/**
 * Meldet die Bildschirmtastatur an das CSS: `data-keyboard="open"` und
 * `--keyboard-inset` an `<html>`. iOS legt die Tastatur über die Seite, ohne das
 * Fenster zu verkleinern; feste Leisten lägen sonst darunter.
 */
export function useKeyboardInset(): void {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const root = document.documentElement;
    let frame = 0;

    function reset() {
      delete root.dataset.keyboard;
      root.style.removeProperty('--keyboard-inset');
    }
    function update() {
      if (!viewport) return;
      // `height` schrumpft auch beim Vergrößern mit zwei Fingern.
      const hidden = layoutHeight() - viewport.height * viewport.scale;
      if (hidden < MIN_KEYBOARD_PX || !opensKeyboard(document.activeElement)) {
        reset();
        return;
      }
      const inset = Math.max(0, layoutHeight() - viewport.height - viewport.offsetTop);
      root.dataset.keyboard = 'open';
      root.style.setProperty('--keyboard-inset', `${Math.round(inset)}px`);
    }
    function schedule() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    }

    viewport.addEventListener('resize', schedule);
    viewport.addEventListener('scroll', schedule);
    document.addEventListener('focusin', schedule);
    document.addEventListener('focusout', schedule);
    return () => {
      cancelAnimationFrame(frame);
      viewport.removeEventListener('resize', schedule);
      viewport.removeEventListener('scroll', schedule);
      document.removeEventListener('focusin', schedule);
      document.removeEventListener('focusout', schedule);
      reset();
    };
  }, []);
}
