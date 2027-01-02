import { useEffect } from 'react';

/** Kleinere Unterschiede sind die Adressleiste des Browsers, nicht die Tastatur. */
const MIN_KEYBOARD_PX = 150;
/** Ohne weiteres Ereignis gilt das Scrollen als beendet. */
const SCROLL_END_MS = 120;
/** Bis zu dieser Bewegung je Ereignis fällt der Versatz um ein Bild nicht auf. */
const SLOW_SCROLL_PX = 4;
/** iOS meldet auch in Ruhe Bruchteile neben der Seite. */
const ROUNDING_PX = 1;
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
 * Abstand fester Leisten zur Fensterunterkante. Verkleinert das System die Seite selbst
 * (`interactive-widget` in `index.html`), ist er null. Ältere iOS-Versionen legen die
 * Tastatur darüber und verschieben beim Scrollen nur den sichtbaren Ausschnitt.
 */
function insetOf({ height, scale, offsetTop }: VisualViewport): number {
  if (layoutHeight() - height * scale < MIN_KEYBOARD_PX) return 0;
  const covered = layoutHeight() - height;
  // Beim Nachfedern liegt der Ausschnitt kurz außerhalb der Seite.
  return covered - Math.min(Math.max(offsetTop, 0), covered);
}

/** Ausschnitt jenseits von Seitenanfang oder -ende. */
const isBouncing = ({ height, offsetTop }: VisualViewport): boolean =>
  offsetTop < -ROUNDING_PX || offsetTop > layoutHeight() - height + ROUNDING_PX;

/** Größte Höhe seit dem letzten Drehen: das Fenster ohne Tastatur. */
function trackFullHeight(): () => number {
  let width = 0;
  let full = 0;
  return () => {
    const { clientWidth } = document.documentElement;
    full = clientWidth === width ? Math.max(full, layoutHeight()) : layoutHeight();
    width = clientWidth;
    return full;
  };
}

/**
 * Meldet die Bildschirmtastatur an das CSS: `data-keyboard="open"` und
 * `--keyboard-inset` an `<html>`. Beim schnellen Scrollen bleibt der Wert stehen:
 * Nachgeführt käme er immer ein Bild zu spät, und „Speichern“ würde wackeln.
 */
export function useKeyboardInset(): void {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const root = document.documentElement;
    const fullHeight = trackFullHeight();
    fullHeight();
    let frame = 0;
    let lastOffset = viewport.offsetTop;
    let scrollEnd: ReturnType<typeof setTimeout> | undefined;

    function reset() {
      delete root.dataset.keyboard;
      root.style.removeProperty('--keyboard-inset');
    }
    function update() {
      if (!viewport) return;
      // `height` schrumpft auch beim Vergrößern mit zwei Fingern.
      const hidden = fullHeight() - viewport.height * viewport.scale;
      if (hidden < MIN_KEYBOARD_PX || !opensKeyboard(document.activeElement)) {
        reset();
        return;
      }
      root.dataset.keyboard = 'open';
      root.style.setProperty('--keyboard-inset', `${Math.round(insetOf(viewport))}px`);
    }
    function schedule() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    }
    /** Wartet, bis sich der Ausschnitt nicht mehr bewegt; iOS lässt dabei Ereignisse aus. */
    function scheduleAtRest() {
      const before = viewport?.offsetTop;
      clearTimeout(scrollEnd);
      scrollEnd = setTimeout(() => {
        if (viewport?.offsetTop === before) schedule();
        else scheduleAtRest();
      }, SCROLL_END_MS);
    }
    // Beim Nachfedern gesetzt, zeichnet iOS die Leiste danach nicht mehr an die neue Stelle.
    function handleResize() {
      if (viewport && isBouncing(viewport)) scheduleAtRest();
      else schedule();
    }
    function handleScroll() {
      if (!viewport) return;
      const moved = Math.abs(viewport.offsetTop - lastOffset);
      lastOffset = viewport.offsetTop;
      if (moved <= SLOW_SCROLL_PX && !isBouncing(viewport)) schedule();
      scheduleAtRest();
    }

    viewport.addEventListener('resize', handleResize);
    viewport.addEventListener('scroll', handleScroll);
    document.addEventListener('focusin', schedule);
    document.addEventListener('focusout', schedule);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(scrollEnd);
      viewport.removeEventListener('resize', handleResize);
      viewport.removeEventListener('scroll', handleScroll);
      document.removeEventListener('focusin', schedule);
      document.removeEventListener('focusout', schedule);
      reset();
    };
  }, []);
}
