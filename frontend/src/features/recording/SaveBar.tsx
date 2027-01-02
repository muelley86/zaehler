import { useEffect, useRef } from 'react';
import { Check } from 'lucide-react';

import { Button, cx } from '@/components/ui';

interface SaveBarProps {
  label?: string;
  busy: boolean;
  disabled: boolean;
  error: string | null;
  /** Register, die auf eine Entscheidung warten. */
  held?: string | null;
  warning?: string | null;
  success: string | null;
}

/** Am Handy ist die Leiste fest; was darüber schwebt, braucht ihre Höhe (`--save-bar`). */
function usePublishedHeight() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const bar = ref.current;
    if (!bar || typeof ResizeObserver === 'undefined') return;
    const { style } = document.documentElement;
    const observer = new ResizeObserver(() =>
      style.setProperty('--save-bar', `${bar.offsetHeight}px`),
    );
    observer.observe(bar);
    return () => {
      observer.disconnect();
      style.removeProperty('--save-bar');
    };
  }, []);
  return ref;
}

/**
 * Speichern-Leiste samt Rückmeldung. Die Meldungen stehen bewusst hier und
 * nicht am Formularende: auf dem Smartphone klebt die Leiste im Sichtbereich,
 * das Formularende liegt weit darunter. In der Spalte der Übersicht (`aside`) klebt sie an deren Ende.
 */
export function SaveBar(props: SaveBarProps) {
  const { label = 'Speichern', busy, disabled, error, held, warning, success } = props;
  const ref = usePublishedHeight();
  return (
    <div
      ref={ref}
      data-testid="save-bar"
      className="fixed right-0 bottom-(--app-bottom) left-0 z-20 space-y-2 border-t-hairline border-border bg-surface-high px-4 py-3 md:static md:bottom-auto md:border-0 md:bg-transparent md:p-0 md:pt-2 [aside_&]:sticky [aside_&]:bottom-0 [aside_&]:bg-bg [aside_&]:pb-2"
    >
      <Message tone="danger" testId="record-error" text={error} />
      <Message tone="warning" testId="record-held" text={held} />
      <Message tone="warning" testId="record-photo-warning" text={warning} />
      <Message tone="success" testId="record-success" text={success} />
      <Button
        type="submit"
        variant="filled"
        size="lg"
        fullWidth
        leftIcon={<Check size={18} aria-hidden />}
        disabled={busy || disabled}
      >
        {busy ? 'Speichere…' : label}
      </Button>
    </div>
  );
}

const TONES = {
  danger: 'border-danger/40 bg-danger/10 text-danger',
  warning: 'border-warning/40 bg-warning/10 text-secondary',
  success: 'border-success/40 bg-success/10 text-success',
};

interface MessageProps {
  tone: keyof typeof TONES;
  testId: string;
  text: string | null | undefined;
}

function Message({ tone, testId, text }: MessageProps) {
  if (!text) return null;
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      data-testid={testId}
      className={cx('rounded-card border-hairline p-3 text-caption', TONES[tone])}
    >
      {text}
    </div>
  );
}
