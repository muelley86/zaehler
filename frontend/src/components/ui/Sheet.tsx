import { useEffect, useId, useRef } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

import { cx } from './cx';
import { useDialogLayer } from './dialogLayers';
import { useScrollLock } from './useScrollLock';
import { useSheetDrag } from './useSheetDrag';

// Auswahl deckt die im Sheet üblichen Steuerelemente ab (Buttons, Inputs,
// Links, Formularfelder) — ausreichend für Fokus-erstes-Element und den
// Tab-Trap, ohne den Aufwand eines vollen a11y-Utility-Pakets.
const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
}

export function Sheet({
  open,
  onClose,
  title,
  dismissible = true,
  describedBy,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  /** `false`: kein Schließen aus Versehen (Escape, Hintergrund, Wegziehen), nur per Knopf. */
  dismissible?: boolean;
  /** Id des Textes, den Vorleseprogramme beim Öffnen mit vorlesen. */
  describedBy?: string | undefined;
  children: ReactNode;
}) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const dragHandlers = useSheetDrag(panelRef, onClose);

  const isTopLayer = useDialogLayer(open);

  useEffect(() => {
    if (!open || !dismissible) return;
    function onKey(e: KeyboardEvent) {
      // Ignoriert bereits konsumierte Escapes — z. B. ein offenes
      // Dropdown-Popover, das per capture-Listener zuerst dran ist und
      // sich selbst schließt, statt gleich das ganze Sheet zuzumachen.
      if (e.key !== 'Escape' || e.defaultPrevented || !isTopLayer()) return;
      // Der Dialog darunter soll dasselbe Escape nicht auch noch bekommen.
      e.preventDefault();
      onClose();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose, dismissible, isTopLayer]);

  // Fokus-Management: beim Öffnen den zuletzt fokussierten Opener merken
  // und den Fokus ins Panel holen (erstes fokussierbares Element, sonst der
  // Schließen-Button) — per requestAnimationFrame, weil das Portal-Panel
  // erst nach dem Commit im DOM steht. Beim Schließen (Effekt-Cleanup) geht
  // der Fokus zurück an den Opener.
  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement;
    const raf = requestAnimationFrame(() => {
      // Hat der Nutzer den Fokus inzwischen selbst verschoben (z. B. ein
      // Dropdown im Sheet geöffnet, dessen Suchfeld per autoFocus fokussiert
      // ist), ihn nicht wieder wegreißen — sonst landen Tastatureingaben
      // auf dem Schließen-Button statt im Feld.
      const active = document.activeElement;
      if (active !== opener && active !== null && active !== document.body) return;
      const panel = panelRef.current;
      const focusable = panel ? getFocusableElements(panel) : [];
      // Statt `autoFocus`: das griffe, bevor der Opener gemerkt ist.
      const preferred = panel?.querySelector<HTMLElement>('[data-autofocus]');
      const target = preferred ?? focusable[0] ?? closeButtonRef.current;
      target?.focus();
    });
    return () => {
      cancelAnimationFrame(raf);
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, [open]);

  useScrollLock(open);

  // Tab-Trap AM PANEL (nicht an document) — an den Rändern der
  // fokussierbaren Liste zyklisch wrappen. Bewusst nicht global, damit ein
  // portaled Dropdown-Popover (liegt außerhalb des Panels im DOM) seinen
  // eigenen Tab-Kreis behält und hier nicht mit hineingezogen wird.
  function handlePanelKeyDown(e: ReactKeyboardEvent<HTMLDivElement>) {
    if (e.key !== 'Tab') return;
    const panel = panelRef.current;
    if (!panel) return;
    const focusable = getFocusableElements(panel);
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!first || !last) return;
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  if (!open) return null;
  if (typeof document === 'undefined') return null;

  // Render via Portal direkt auf document.body. Kritisch für iOS Safari:
  // Ein Ancestor mit ``filter`` oder ``transform`` macht
  // das Element zum containing block für ``position: fixed``, wodurch das
  // Sheet auf die Container-Größe schrumpft — sichtbar als "kleines
  // graues Fenster" statt eines viewport-füllenden Modals.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center md:items-center">
      {dismissible ? (
        <button
          type="button"
          aria-label="Sheet schließen"
          onClick={onClose}
          className="sheet-backdrop absolute inset-0 bg-black/40"
        />
      ) : (
        <div className="sheet-backdrop absolute inset-0 bg-black/40" />
      )}
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={describedBy}
        onKeyDown={handlePanelKeyDown}
        className={cx(
          'sheet-panel relative z-10 w-full max-w-lg border-hairline border-border bg-surface-high',
          'shadow-float',
          'rounded-t-sheet md:rounded-card',
          'md:max-h-[80vh]',
          'max-h-[90vh] overflow-y-auto pb-[env(safe-area-inset-bottom)]',
        )}
      >
        {/* Am Handy lässt sich der Dialog an der ganzen Kopfzeile wegziehen. */}
        <div
          data-testid="sheet-handle"
          className="sticky top-0 z-10 touch-none bg-surface-high md:touch-auto"
          {...(dismissible ? dragHandlers : {})}
        >
          <div className="flex justify-center pt-2 md:hidden">
            <div className="h-1 w-9 rounded-full bg-fill-strong" />
          </div>
          <div className="flex items-center justify-between border-b-hairline border-separator px-5 py-3">
            <div id={titleId} className="text-headline text-label">
              {title}
            </div>
            <button
              ref={closeButtonRef}
              type="button"
              onClick={onClose}
              aria-label="Schließen"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-fill text-secondary transition-colors hover:bg-fill-strong md:h-8 md:w-8"
            >
              <X size={16} />
            </button>
          </div>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
