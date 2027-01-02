/** Zeigt die Rückfragen aus `dialogs.ts`, immer eine nach der anderen. */

import { useEffect, useId, useRef, useState, useSyncExternalStore, type FormEvent } from 'react';
import { useLocation } from 'react-router';

import { errorMessage } from '@/lib/api';

import { Button } from './Button';
import {
  cancelDialogs,
  currentDialog,
  isDialogOpen,
  runDialog,
  showMessage,
  subscribeDialogs,
  type ConfirmOptions,
  type DialogRequest,
  type MessageOptions,
  type TextOptions,
} from './dialogs';
import { Sheet } from './Sheet';
import { TextField } from './TextField';

const FALLBACK_ERROR = 'Das hat nicht geklappt. Bitte erneut versuchen.';

export function DialogHost() {
  const request = useSyncExternalStore(subscribeDialogs, currentDialog);
  useCancelOnNavigation();
  return request ? <Dialog key={request.id} request={request} /> : null;
}

/** Eine Rückfrage gehört zu der Seite und Ansicht (`?ansicht=`), auf der sie gestellt wurde. */
function useCancelOnNavigation(): void {
  const { pathname, search } = useLocation();
  const page = pathname + search;
  const shown = useRef(page);
  useEffect(() => {
    if (shown.current === page) return;
    shown.current = page;
    cancelDialogs();
  }, [page]);
}

function Dialog({ request }: { request: DialogRequest }) {
  const { id } = request;
  if (request.kind === 'confirm') {
    return <ConfirmDialog id={id} options={request.options} onSettle={request.settle} />;
  }
  if (request.kind === 'text') {
    return <TextDialog id={id} options={request.options} onSettle={request.settle} />;
  }
  return <MessageDialog id={id} options={request.options} onSettle={request.settle} />;
}

/**
 * Führt die Handlung im offenen Dialog aus; `true`, wenn sie gelungen ist. Hat der Nutzer die
 * Seite inzwischen verlassen, erscheint der Fehler als eigene Meldung und `onLost` beendet die Frage.
 */
function useRun(id: number, title: string, onLost: () => void, errorText = FALLBACK_ERROR) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function execute(run: () => Promise<void>): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      await runDialog(id, run);
      return true;
    } catch (err) {
      const text = errorMessage(err, errorText);
      if (!isDialogOpen(id)) {
        onLost();
        void showMessage({ title, text });
        return false;
      }
      setError(text);
      setBusy(false);
      return false;
    }
  }
  return { busy, error, execute };
}

interface DialogProps<TOptions, TValue> {
  id: number;
  options: TOptions;
  onSettle: (value: TValue) => void;
}

function ConfirmDialog({ id, options, onSettle }: DialogProps<ConfirmOptions, boolean>) {
  const { title, text, confirmLabel, destructive = false, run, errorText } = options;
  const { busy, error, execute } = useRun(id, title, () => onSettle(false), errorText);
  const textId = useId();

  async function confirm() {
    if (!run || (await execute(run))) onSettle(true);
  }

  return (
    <Sheet
      open
      onClose={() => (busy ? undefined : onSettle(false))}
      dismissible={!busy}
      title={title}
      describedBy={text ? textId : undefined}
    >
      <div className="space-y-5">
        {text ? (
          <p id={textId} className="text-body whitespace-pre-line text-secondary">
            {text}
          </p>
        ) : null}
        <DialogError message={error} />
        <DialogButtons>
          <Button onClick={() => onSettle(false)} disabled={busy}>
            Abbrechen
          </Button>
          <Button
            variant={destructive ? 'destructive' : 'filled'}
            onClick={() => void confirm()}
            disabled={busy}
          >
            {confirmLabel}
          </Button>
        </DialogButtons>
      </div>
    </Sheet>
  );
}

function TextDialog({ id, options, onSettle }: DialogProps<TextOptions, string | null>) {
  const {
    title,
    label,
    hint,
    confirmLabel,
    type = 'text',
    minLength = 1,
    run,
    errorText,
  } = options;
  const { busy, error, execute } = useRun(id, title, () => onSettle(null), errorText);
  const [input, setInput] = useState('');
  const value = type === 'password' ? input : input.trim();
  const tooShort = value.length < minLength;

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // Das Portal steht im Dokument getrennt, im React-Baum kann ein Formular darüber liegen.
    e.stopPropagation();
    if (tooShort || busy) return;
    if (!run || (await execute(() => run(value)))) onSettle(value);
  }

  return (
    <Sheet
      open
      onClose={() => (busy ? undefined : onSettle(null))}
      dismissible={!busy}
      title={title}
    >
      <form onSubmit={(e) => void submit(e)} className="space-y-5">
        <TextField
          label={label}
          hint={hint}
          type={type}
          autoComplete={type === 'password' ? 'new-password' : 'off'}
          data-autofocus
          value={input}
          onChange={(e) => setInput(e.target.value)}
        />
        <DialogError message={error} />
        <DialogButtons>
          <Button onClick={() => onSettle(null)} disabled={busy}>
            Abbrechen
          </Button>
          <Button type="submit" variant="filled" disabled={busy || tooShort}>
            {confirmLabel}
          </Button>
        </DialogButtons>
      </form>
    </Sheet>
  );
}

function MessageDialog({ options, onSettle }: DialogProps<MessageOptions, void>) {
  const textId = useId();
  return (
    <Sheet open onClose={() => onSettle()} title={options.title} describedBy={textId}>
      <div className="space-y-5">
        <p id={textId} className="text-body whitespace-pre-line text-secondary">
          {options.text}
        </p>
        <DialogButtons>
          <Button onClick={() => onSettle()}>Schließen</Button>
        </DialogButtons>
      </div>
    </Sheet>
  );
}

function DialogError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="text-body text-danger">
      {message}
    </p>
  );
}

function DialogButtons({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap justify-end gap-2 max-md:*:flex-1">{children}</div>;
}
