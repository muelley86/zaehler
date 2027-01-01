import { memo, useId, useRef } from 'react';
import type { ReactNode, RefObject } from 'react';
import { TriangleAlert } from 'lucide-react';

import { Button, TextField, cx } from '@/components/ui';
import { formatDateDe, formatDe } from '@/lib/format';
import { isObisCode } from '@/lib/meterLabels';
import type { ConsumptionPoint, RegisterRead, RegisterStateRead } from '@/lib/types';

import type { OpenWarning } from './formStore';
import { readingDate } from './readingTime';
import type { ReadingTime } from './recordDraft';
import { usageNotice } from './usageHint';
import { ABOVE_BAR } from './useFieldAboveBar';

interface RegisterFieldProps {
  register: RegisterRead;
  state: RegisterStateRead | null;
  /** true, wenn der angezeigte letzte Stand ein noch nicht gesyncter Offline-Wert ist. */
  statePending: boolean;
  value: string;
  time: ReadingTime;
  transformerFactor: number | null;
  /** Monatswerte dieses Registers als Maßstab, leer ohne Übersicht. */
  months: ConsumptionPoint[];
  /** Was ein leeres Feld bedeutet; null, solange nichts zu sagen ist. */
  emptyHint: string | null;
  warning: OpenWarning | null;
  setValue: (registerId: number, v: string) => void;
  onConfirm: (registerId: number) => void;
}

// React.memo: Beim Tippen rendert nur das betroffene Feld neu; alle Props
// müssen dafür stabile Referenzen haben.
export const RegisterField = memo(function RegisterField(props: RegisterFieldProps) {
  const { register, value, warning, setValue, onConfirm } = props;
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const lastId = useId();
  const noticeId = useId(); // Hinweis oder Warnung, nie beides
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <label htmlFor={inputId} className="text-body font-semibold text-label">
          {register.label}
        </label>
        {isObisCode(register.obis_code) ? (
          <code className="num text-caption text-tertiary">{register.obis_code}</code>
        ) : null}
      </div>
      <LastReading id={lastId} {...props} />
      <TextField
        ref={inputRef}
        id={inputId}
        aria-describedby={`${lastId} ${noticeId}`}
        aria-invalid={warning?.source === 'server' || undefined}
        type="text"
        inputMode="decimal"
        pattern="[0-9.,]+"
        value={value}
        onChange={(e) => setValue(register.id, e.target.value)}
        placeholder="leer = nicht erfassen"
        trailing={<Unit>{register.unit}</Unit>}
        numeric
        inputClassName={cx('text-right text-headline', ABOVE_BAR)}
      />
      <p
        role="status"
        id={warning ? undefined : noticeId}
        className="px-3.5 text-right text-caption text-secondary"
      >
        {warning ? null : <FieldMessage {...props} />}
      </p>
      {warning ? (
        <ServerWarning
          textId={noticeId}
          warning={warning}
          inputRef={inputRef}
          onConfirm={() => onConfirm(register.id)}
        />
      ) : null}
    </div>
  );
});

function Unit({ children }: { children: string }) {
  return <span className="shrink-0 text-body text-tertiary normal-case">{children}</span>;
}

/** Letzter Stand mit denselben Abständen wie das Feld darunter: Ziffer über Ziffer. */
function LastReading(props: { id: string } & RegisterFieldProps) {
  const { id, register, state, statePending } = props;
  const value = state?.last_reading_value ?? null;
  const date = state?.last_reading_at ? ` ${formatDateDe(state.last_reading_at)}` : '';
  return (
    <div id={id} className="flex items-baseline gap-2 px-3.5">
      <span className="text-caption text-tertiary">
        {value === null ? 'zuletzt' : `zuletzt${date}${statePending ? ', ausstehend' : ''}`}
      </span>{' '}
      <span className="num min-w-0 flex-1 text-right text-headline text-label">
        {value === null ? '—' : formatDe(value)}
      </span>{' '}
      {value === null ? null : <Unit>{register.unit}</Unit>}
    </div>
  );
}

function Attention({ children }: { children: ReactNode }) {
  return (
    <span className="flex items-start justify-end gap-1.5 font-semibold text-warning">
      <TriangleAlert size={16} aria-hidden className="mt-px shrink-0" />
      <span>{children}</span>
    </span>
  );
}

function FieldMessage(props: RegisterFieldProps) {
  const { register, state, value, time, transformerFactor, months, emptyHint } = props;
  if (value.trim() === '') return emptyHint;
  const at = readingDate(time);
  const notice = usageNotice({ state, raw: value, at, transformerFactor, months });
  if (notice === null) return null;
  const amount = `${formatDe(notice.amount)} ${register.unit}`;
  if (notice.below) return <Attention>Kleiner als der letzte Stand ({amount})</Attention>;
  return (
    <>
      <span>{amount} seit der letzten Ablesung</span>
      {notice.factor !== null ? (
        <Attention>
          Etwa {formatDe(Math.round(notice.factor))}-mal so viel wie im stärksten Monat
        </Attention>
      ) : null}
    </>
  );
}

interface ServerWarningProps {
  textId: string;
  warning: OpenWarning;
  inputRef: RefObject<HTMLInputElement | null>;
  onConfirm: () => void;
}

/** Zurückgehaltener Stand: Die Entscheidung fällt hier am Register. */
function ServerWarning({ textId, warning, inputRef, onConfirm }: ServerWarningProps) {
  return (
    <div
      role="alert"
      className="mt-2 space-y-2.5 rounded-card border-hairline border-warning/40 bg-warning/10 p-3 text-caption text-secondary"
    >
      <p id={textId} className="flex items-start gap-2">
        <TriangleAlert size={16} aria-hidden className="mt-px shrink-0 text-warning" />
        <span className="min-w-0 break-words">
          {warning.text}
          {warning.source === 'offline'
            ? ' Der Server ist nicht erreichbar, der Stand wird nur offline gespeichert.'
            : null}
        </span>
      </p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="bordered" aria-describedby={textId} onClick={onConfirm}>
          Trotzdem speichern
        </Button>
        <Button size="sm" variant="plain" onClick={() => inputRef.current?.focus()}>
          Korrigieren
        </Button>
      </div>
    </div>
  );
}
