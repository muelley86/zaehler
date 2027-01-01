import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown } from 'lucide-react';

import { cx } from './cx';

const PANEL_WIDTH = 256; // Mindestbreite (entspricht w-64)
// Mindestplatz unterhalb des Triggers, ab dem noch nach unten geöffnet wird —
// darunter (z. B. Trigger nahe am unteren Sheet-Rand) öffnet das Panel nach
// oben, sofern dort mehr Platz ist.
const MIN_PANEL_SPACE = 240;

/**
 * Generische Popover-Hülle: ein Trigger-Button, der ein schwebendes Panel
 * öffnet. Das Panel wird per Portal an ``document.body`` gerendert und fix
 * positioniert — so entkommt es ``overflow-hidden``/Stacking-Contexts von
 * Vorfahren (z. B. einer Filterkarte) und liegt immer obenauf.
 * Schließt bei Klick außerhalb und Escape.
 *
 * Basis für {@link MultiSelectDropdown} (Pills/Filter) und
 * {@link SingleSelectDropdown} (Formularfeld, ``variant="field"``). Direkt
 * nutzbar für beliebigen Panel-Inhalt (z. B. ein Datumsbereich-Filter).
 *
 * ``children`` darf eine Funktion ``(close) => ReactNode`` sein — nützlich für
 * Einfach-Auswahl, die beim Klick auf eine Option schließen soll.
 */
export function Dropdown({
  label,
  badge,
  children,
  align = 'left',
  variant = 'pill',
  dense = false,
  large = false,
  hideChevron = false,
  id,
  ariaLabelledBy,
  panelWidth = PANEL_WIDTH,
}: {
  label: ReactNode;
  /** Aktiv-Zähler (nur ``pill``). > 0 → Trigger aktiv gestylt und zeigt das Badge. */
  badge?: number;
  children: ReactNode | ((close: () => void) => ReactNode);
  align?: 'left' | 'right';
  /** ``pill`` = kompakter Filter-Trigger, ``field`` = volle Breite wie ein Formularfeld. */
  variant?: 'pill' | 'field';
  /** Blendet das Chevron aus — schafft Textbreite in sehr engen Triggern. */
  hideChevron?: boolean;
  /** Kompaktere Schrift/Höhe für enge Container (z. B. Sidebar). */
  dense?: boolean;
  /** Größere Schrift/Höhe für Touch-Leisten (nur ``pill``); hat Vorrang vor ``dense``. */
  large?: boolean;
  /** DOM-id des Trigger-Buttons (z. B. für ``aria-labelledby``). */
  id?: string;
  /** ``aria-labelledby`` des Trigger-Buttons — verknüpft ein sichtbares Feld-Label. */
  ariaLabelledBy?: string | undefined;
  /** Mindestbreite des Panels in px (am Handy begrenzt ``max-w`` auf den Viewport). */
  panelWidth?: number;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    width: number;
    maxHeight: number;
  } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const active = badge !== undefined && badge > 0;
  const isField = variant === 'field';

  const place = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const width = Math.max(panelWidth, r.width);
    const rawLeft = align === 'right' ? r.right - width : r.left;
    const left = Math.max(8, Math.min(rawLeft, window.innerWidth - width - 8));

    const spaceBelow = window.innerHeight - r.bottom - 8;
    const spaceAbove = r.top - 8;
    const maxHeightCap = 0.7 * window.innerHeight;

    if (spaceBelow < MIN_PANEL_SPACE && spaceAbove > spaceBelow) {
      // Zu wenig Platz unterhalb (z. B. Trigger im Bottom-Sheet) und oben
      // ist mehr Raum: Panel nach oben öffnen statt am Viewport-Rand
      // abgeschnitten zu werden.
      const maxHeight = Math.max(160, Math.min(spaceAbove, maxHeightCap));
      setPos({ bottom: window.innerHeight - r.top + 4, left, width, maxHeight });
    } else {
      const maxHeight = Math.max(160, Math.min(spaceBelow, maxHeightCap));
      setPos({ top: r.bottom + 4, left, width, maxHeight });
    }
  }, [align, panelWidth]);

  useEffect(() => {
    if (!open) return;
    place();
    // capture: true + preventDefault, damit ein Escape zuerst das Dropdown
    // schließt und NICHT gleichzeitig ein umgebendes Sheet — dessen
    // Escape-Handler (an document, bubble) prüft defaultPrevented und
    // ignoriert den Tastendruck dann. Erstes Escape = Dropdown, zweites
    // Escape = Sheet.
    function onKey(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      setOpen(false);
    }
    function onPointer(e: MouseEvent) {
      const t = e.target as Node;
      if (triggerRef.current?.contains(t) || panelRef.current?.contains(t)) return;
      setOpen(false);
    }
    document.addEventListener('keydown', onKey, { capture: true });
    document.addEventListener('mousedown', onPointer);
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      document.removeEventListener('keydown', onKey, { capture: true });
      document.removeEventListener('mousedown', onPointer);
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [open, place]);

  const content = typeof children === 'function' ? children(() => setOpen(false)) : children;

  return (
    <div className={isField ? 'block w-full' : 'inline-block'}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        aria-labelledby={ariaLabelledBy}
        onClick={() => {
          if (!open) place();
          setOpen((o) => !o);
        }}
        aria-haspopup="true"
        aria-expanded={open}
        className={
          isField
            ? cx(
                'flex w-full items-center justify-between gap-2 rounded-pill border-hairline border-border bg-fill text-label transition-colors hover:bg-fill-strong',
                dense ? 'h-9 px-3 text-body-sm' : 'h-11 px-3.5 text-body',
              )
            : cx(
                'flex items-center gap-1.5 rounded-pill border-hairline tracking-tight transition-[background,color,border-color]',
                large
                  ? 'px-4 py-2 text-body font-semibold'
                  : dense
                    ? 'px-3 py-1 text-caption font-medium'
                    : 'px-3 py-1.5 text-body-sm font-medium',
                active
                  ? 'border-primary bg-primary-soft text-primary-deep'
                  : 'border-border bg-fill text-secondary hover:bg-fill-strong',
              )
        }
      >
        <span className={isField ? 'min-w-0 flex-1 truncate text-left' : undefined}>{label}</span>
        {!isField && active ? (
          <span className="num inline-flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-primary-fill px-1.5 text-caption font-semibold text-white">
            {badge}
          </span>
        ) : null}
        {hideChevron ? null : (
          <ChevronDown
            size={isField ? 16 : 14}
            aria-hidden
            className={cx(
              'shrink-0 transition-transform',
              isField && 'text-tertiary',
              open && 'rotate-180',
            )}
          />
        )}
      </button>
      {open && pos
        ? createPortal(
            <div
              ref={panelRef}
              data-testid="dropdown-panel"
              style={{
                position: 'fixed',
                ...(pos.top !== undefined ? { top: pos.top } : { bottom: pos.bottom }),
                left: pos.left,
                width: pos.width,
                maxHeight: pos.maxHeight,
              }}
              className="z-50 max-w-[calc(100vw-1rem)] overflow-hidden rounded-card border-hairline border-border bg-surface-high shadow-float"
            >
              {content}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
