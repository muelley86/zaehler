/**
 * Meldung nach dem Speichern mit „Rückgängig“. Sie gehört der Seite, nicht dem
 * Formular, und übersteht so den Wechsel der Messstelle.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { FocusEvent, RefObject } from 'react';
import { X } from 'lucide-react';

import { Button, cx } from '@/components/ui';
import { refreshOverview } from '@/features/overview/overviewStore';

import type { SavedGroup } from './RecordPanel';
import { undoSave } from './undoSave';
import { READINGS_CHANGED_EVENT } from './useRecordData';

const VISIBLE_MS = 8000;
/** So lange bleibt die Meldung nach dem Anhalten mindestens noch stehen. */
const MIN_REST_MS = 2000;

type Phase = 'offer' | 'busy' | 'done' | 'failed';

interface Result {
  removed: number;
  failed: number;
  sending: number;
}

function resultText({ removed, failed, sending }: Result): string {
  if (failed === 0) return 'Rückgängig gemacht.';
  if (sending === failed) {
    return 'Der Eintrag wird schon übertragen. Lösche ihn in den Erfassungen.';
  }
  const total = removed + failed;
  if (total === 1) return 'Der Stand ließ sich nicht löschen. Prüfe die Erfassungen.';
  const verb = failed === 1 ? 'ließ' : 'ließen';
  return `${failed} von ${total} Ständen ${verb} sich nicht löschen. Prüfe die Erfassungen.`;
}

/** Frist ab Erscheinen; angehalten läuft danach die Restzeit weiter. */
function useExpiry(phase: Phase, held: boolean, expire: () => void): void {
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

interface UndoNoticeProps {
  group: SavedGroup;
  /** Erfolgsmeldung des Speicherns. */
  message: string;
  /** Mindestens ein Stand ist entfernt. */
  onUndone: (group: SavedGroup) => void;
  onExpire: () => void;
}

/** Eine Lieferung (leere Listen) lässt sich nicht zurücknehmen. */
export function UndoNotice(props: UndoNoticeProps) {
  const { readingIds, itemIds } = props.group;
  return readingIds.length + itemIds.length > 0 ? <Notice {...props} /> : null;
}

function useUndo({ group, onUndone }: UndoNoticeProps) {
  const [phase, setPhase] = useState<Phase>('offer');
  const [result, setResult] = useState<string | null>(null);
  const started = useRef(false);
  async function run() {
    if (started.current) return;
    started.current = true;
    setPhase('busy');
    const outcome = await undoSave(group);
    setResult(resultText(outcome));
    setPhase(outcome.failed === 0 ? 'done' : 'failed');
    if (outcome.removed === 0) return;
    onUndone(group);
    window.dispatchEvent(new Event(READINGS_CHANGED_EVENT));
    await refreshOverview();
  }
  return { phase, result, run };
}

function Notice(props: UndoNoticeProps) {
  const { phase, result, run } = useUndo(props);
  const box = useRef<HTMLDivElement>(null);
  const { hovered, focused, dismiss, handlers } = useHold(box, props.onExpire);
  // Nach dem Löschen hält der Fokus nicht mehr: Am Handy bliebe er sonst liegen.
  useExpiry(phase, hovered || (focused && phase === 'offer'), dismiss);

  function undo() {
    // Der gesperrte Knopf verlöre den Fokus.
    if (box.current?.contains(document.activeElement)) box.current.focus();
    void run();
  }

  return (
    <div
      ref={box}
      tabIndex={-1}
      data-testid="undo-notice"
      {...handlers}
      className={cx(
        'fixed inset-x-4 bottom-[calc(var(--app-bottom)+var(--save-bar,5rem)+0.5rem)] z-20',
        'flex items-center gap-3 rounded-card border-hairline bg-surface-high p-3 shadow-float',
        'md:sticky md:inset-x-auto md:bottom-4 md:mt-3',
        phase === 'failed' ? 'border-danger' : 'border-border-strong',
      )}
    >
      <NoticeText result={result} message={props.message} failed={phase === 'failed'} />
      {result === null ? (
        <Button variant="bordered" disabled={phase === 'busy'} onClick={undo}>
          Rückgängig
        </Button>
      ) : null}
      {phase === 'failed' ? <CloseButton onClick={dismiss} /> : null}
    </div>
  );
}

interface NoticeTextProps {
  result: string | null;
  message: string;
  failed: boolean;
}

function NoticeText({ result, message, failed }: NoticeTextProps) {
  return (
    <p
      role="status"
      data-testid={result === null ? 'record-success' : 'undo-result'}
      className={cx('min-w-0 flex-1 text-body-sm', failed ? 'text-danger' : 'text-label')}
    >
      {result ?? message}
    </p>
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
