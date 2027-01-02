/**
 * Die Meldungen nach dem Speichern mit „Rückgängig“. Sie gehören der Seite, nicht
 * dem Formular, und überstehen so den Wechsel der Messstelle.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { FocusEvent, RefObject } from 'react';
import { X } from 'lucide-react';

import { Button, cx } from '@/components/ui';

import type { Notice, useUndoNotices } from './useUndoNotices';

const VISIBLE_MS = 8000;
/** So lange bleibt die Meldung nach dem Anhalten mindestens noch stehen. */
const MIN_REST_MS = 2000;

/** Frist ab Erscheinen; angehalten läuft danach die Restzeit weiter. */
function useExpiry(phase: Notice['phase'], held: boolean, expire: () => void): void {
  const rest = useRef(VISIBLE_MS);
  // Jedes Ergebnis bekommt eine neue Frist.
  useEffect(() => {
    rest.current = VISIBLE_MS;
  }, [phase]);
  useEffect(() => {
    // Während des Löschens und bei einem Fehler läuft nichts ab.
    if (held || phase === 'busy' || phase === 'failed') return;
    const started = Date.now();
    const timer = setTimeout(expire, rest.current);
    return () => {
      clearTimeout(timer);
      rest.current = Math.max(rest.current - (Date.now() - started), MIN_REST_MS);
    };
  }, [phase, held, expire]);
}

/** Zurück dorthin, wo der Fokus herkam, sonst in den Seiteninhalt. */
function restoreFocus(before: HTMLElement | null, box: HTMLElement): void {
  const target = before?.isConnected ? before : box.closest('main');
  if (!target) return;
  if (target.tagName === 'MAIN') target.tabIndex = -1;
  target.focus({ preventScroll: true });
}

const leaves = ({ currentTarget, relatedTarget }: FocusEvent): boolean =>
  !(relatedTarget instanceof Node && currentTarget.contains(relatedTarget));

/** Zeiger und Fokus halten die Meldung; beim Verschwinden geht der Fokus nicht verloren. */
function useHold(box: RefObject<HTMLDivElement | null>, onExpire: () => void) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const before = useRef<HTMLElement | null>(null);
  const dismiss = useCallback(() => {
    if (box.current?.contains(document.activeElement)) restoreFocus(before.current, box.current);
    onExpire();
  }, [box, onExpire]);
  const handlers = {
    onPointerEnter: () => setHovered(true),
    onPointerLeave: () => setHovered(false),
    onFocus: (event: FocusEvent) => {
      if (!leaves(event)) return;
      if (event.relatedTarget instanceof HTMLElement) before.current = event.relatedTarget;
      setFocused(true);
    },
    onBlur: (event: FocusEvent) => {
      if (leaves(event)) setFocused(false);
    },
  };
  return { hovered, focused, dismiss, handlers };
}

type UndoNoticesProps = Pick<ReturnType<typeof useUndoNotices>, 'notices' | 'undo' | 'dismiss'>;

/** Der Statusbereich steht immer da, sonst sagen Vorleseprogramme Neues nicht an. */
export function UndoNotices({ notices, undo, dismiss }: UndoNoticesProps) {
  return (
    <div
      role="status"
      aria-atomic="false"
      className={cx(
        'fixed inset-x-4 bottom-[calc(var(--app-bottom)+var(--save-bar,5rem)+0.5rem)] z-20',
        'space-y-2 md:sticky md:inset-x-auto md:bottom-4 [aside_&]:bottom-[calc(var(--save-bar,5rem)+0.5rem)]',
        notices.length > 0 && 'md:mt-3',
      )}
    >
      {notices.map((notice) => (
        <Card key={notice.nr} notice={notice} undo={undo} dismiss={dismiss} />
      ))}
    </div>
  );
}

type CardProps = Pick<UndoNoticesProps, 'undo' | 'dismiss'> & { notice: Notice };

function Card({ notice, undo, dismiss }: CardProps) {
  const { nr, phase, result } = notice;
  const box = useRef<HTMLDivElement>(null);
  const expire = useCallback(() => dismiss(nr), [dismiss, nr]);
  const hold = useHold(box, expire);
  // Nach dem Löschen hält der Fokus nicht mehr: Am Handy bliebe er sonst liegen.
  useExpiry(phase, hold.hovered || (hold.focused && phase === 'offer'), hold.dismiss);

  function handleUndo() {
    // Der gesperrte Knopf verlöre den Fokus.
    if (box.current?.contains(document.activeElement)) box.current.focus();
    void undo(notice);
  }

  return (
    <div
      ref={box}
      tabIndex={-1}
      data-testid="undo-notice"
      {...hold.handlers}
      className={cx(
        'flex items-center gap-3 rounded-card border-hairline bg-surface-high p-3 shadow-float',
        // Über der Tastatur ist wenig Platz, sonst läge sie auf dem Eingabefeld.
        // Ein Fehler steht trotzdem ganz da.
        phase === 'failed' ? 'border-danger' : 'border-border-strong keyboard:h-12 keyboard:py-0',
      )}
    >
      <NoticeText notice={notice} />
      {result === null ? (
        <Button variant="bordered" disabled={phase === 'busy'} onClick={handleUndo}>
          Rückgängig
        </Button>
      ) : null}
      {phase === 'failed' ? <CloseButton onClick={hold.dismiss} /> : null}
    </div>
  );
}

function NoticeText({ notice }: { notice: Notice }) {
  const { group, message, result, phase } = notice;
  return (
    <div className="min-w-0 flex-1 text-body-sm">
      <p className="truncate text-caption text-tertiary keyboard:sr-only" title={group.mpName}>
        {group.mpName}
      </p>
      <p
        data-testid={result === null ? 'record-success' : 'undo-result'}
        className={phase === 'failed' ? 'text-danger' : 'text-label keyboard:truncate'}
      >
        {result ?? message}
      </p>
    </div>
  );
}

function CloseButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Hinweis schließen"
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-secondary hover:bg-fill md:h-8 md:w-8"
    >
      <X size={18} aria-hidden />
    </button>
  );
}
