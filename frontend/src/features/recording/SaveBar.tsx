import { Check } from 'lucide-react';

import { Button } from '@/components/ui';

/**
 * Speichern-Leiste samt Rückmeldung. Die Meldungen stehen bewusst hier und
 * nicht am Formularende: auf dem Smartphone klebt die Leiste im Sichtbereich,
 * das Formularende liegt weit darunter.
 */
export function SaveBar({
  busy,
  disabled,
  error,
  warning = null,
  success,
}: {
  busy: boolean;
  disabled: boolean;
  error: string | null;
  warning?: string | null;
  success: string | null;
}) {
  return (
    <div
      data-testid="save-bar"
      className="fixed right-0 bottom-(--app-bottom) left-0 z-20 space-y-2 border-t-hairline border-border bg-surface-high px-4 py-3 md:static md:bottom-auto md:border-0 md:bg-transparent md:p-0 md:pt-2"
    >
      {error ? (
        <div
          role="alert"
          data-testid="record-error"
          className="rounded-card border-hairline border-danger/40 bg-danger/10 p-3 text-caption text-danger"
        >
          {error}
        </div>
      ) : null}
      {warning ? (
        <div
          role="status"
          data-testid="record-photo-warning"
          className="rounded-card border-hairline border-warning/40 bg-warning/10 p-3 text-caption text-secondary"
        >
          {warning}
        </div>
      ) : null}
      {success ? (
        <div
          role="status"
          data-testid="record-success"
          className="rounded-card border-hairline border-success/40 bg-success/10 p-3 text-caption text-success"
        >
          {success}
        </div>
      ) : null}
      <Button
        type="submit"
        variant="filled"
        size="lg"
        fullWidth
        leftIcon={<Check size={18} />}
        disabled={busy || disabled}
      >
        {busy ? 'Speichere…' : 'Speichern'}
      </Button>
    </div>
  );
}
