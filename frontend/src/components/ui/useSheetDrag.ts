import { useRef, type PointerEvent, type RefObject } from 'react';

import { DESKTOP_QUERY } from '@/lib/useMediaQuery';

/** Ab diesem Weg schließt der Dialog auch bei langsamem Zug. */
const CLOSE_DISTANCE_PX = 120;
/** Ab dieser Geschwindigkeit (px/ms) genügt ein kurzer Wisch … */
const CLOSE_VELOCITY = 0.5;
/** … der aber mehr sein muss als ein Zucken beim Antippen. */
const MIN_SWIPE_PX = 30;
const SETTLE = 'transform 180ms ease-out';

/** Zeitraum vor dem Loslassen, aus dem sich die Geschwindigkeit ergibt. */
const VELOCITY_WINDOW_MS = 100;

interface Sample {
  y: number;
  time: number;
}

interface Drag {
  pointerId: number;
  startY: number;
  samples: Sample[];
}

/**
 * Nicht nur die letzten zwei Ereignisse: das Loslassen meldet der Browser kurz
 * nach der letzten Bewegung am selben Punkt, das Tempo wäre immer 0.
 */
function velocityAt(samples: Sample[], end: Sample): number {
  const first = samples.find((s) => end.time - s.time <= VELOCITY_WINDOW_MS);
  if (!first || first.time >= end.time) return 0;
  return (end.y - first.y) / (end.time - first.time);
}

/**
 * Dialog am Griff nach unten wegziehen. Die Position steht direkt am Element,
 * nicht im State: ein Render je Fingerbewegung ruckelt bei langen Formularen.
 */
export function useSheetDrag(panelRef: RefObject<HTMLElement | null>, onClose: () => void) {
  const drag = useRef<Drag | null>(null);

  function moveTo(offset: number, transition: string) {
    const panel = panelRef.current;
    if (!panel) return;
    panel.style.transition = transition;
    panel.style.transform = offset > 0 ? `translateY(${offset}px)` : '';
  }

  return {
    onPointerDown(e: PointerEvent<HTMLElement>) {
      if (drag.current || e.button !== 0) return;
      // Am Rechner würde das Markieren des Titels den Dialog samt Eingaben schließen.
      if (window.matchMedia(DESKTOP_QUERY).matches) return;
      if (e.target instanceof Element && e.target.closest('button')) return;
      drag.current = {
        pointerId: e.pointerId,
        startY: e.clientY,
        samples: [{ y: e.clientY, time: e.timeStamp }],
      };
      // Sonst endet der Zug, sobald der Finger den Griff verlässt.
      e.currentTarget.setPointerCapture?.(e.pointerId);
    },
    onPointerMove(e: PointerEvent<HTMLElement>) {
      if (drag.current?.pointerId !== e.pointerId) return;
      drag.current = {
        ...drag.current,
        samples: [
          ...drag.current.samples.filter((s) => e.timeStamp - s.time <= VELOCITY_WINDOW_MS),
          { y: e.clientY, time: e.timeStamp },
        ],
      };
      moveTo(e.clientY - drag.current.startY, 'none');
    },
    onPointerUp(e: PointerEvent<HTMLElement>) {
      if (drag.current?.pointerId !== e.pointerId) return;
      const { startY, samples } = drag.current;
      const velocity = velocityAt(samples, { y: e.clientY, time: e.timeStamp });
      const distance = e.clientY - startY;
      drag.current = null;
      // Immer zurück: der Aufrufer kann offen lassen (z. B. bei Rückfragen).
      moveTo(0, SETTLE);
      if (
        distance >= CLOSE_DISTANCE_PX ||
        (distance >= MIN_SWIPE_PX && velocity >= CLOSE_VELOCITY)
      ) {
        onClose();
      }
    },
    onPointerCancel(e: PointerEvent<HTMLElement>) {
      if (drag.current?.pointerId !== e.pointerId) return;
      drag.current = null;
      moveTo(0, SETTLE);
    },
  };
}
