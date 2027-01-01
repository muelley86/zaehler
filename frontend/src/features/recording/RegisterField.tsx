import { memo, useCallback, useMemo } from 'react';

import { TextField } from '@/components/ui';
import { cx } from '@/components/ui/cx';
import { formatDateTimeDe, formatDe, parseDe } from '@/lib/format';
import { isObisCode } from '@/lib/meterLabels';
import type { RegisterRead, RegisterStateRead } from '@/lib/types';

// React.memo: Beim Tippen rendert nur das betroffene Feld neu; `setValue` muss
// dafür eine stabile Referenz haben.
export const RegisterField = memo(function RegisterField({
  register,
  state,
  statePending,
  value,
  setValue,
  transformerFactor,
}: {
  register: RegisterRead;
  state: RegisterStateRead | null;
  /** true, wenn der angezeigte letzte Stand ein noch nicht gesyncter Offline-Wert ist. */
  statePending: boolean;
  value: string;
  setValue: (registerId: number, v: string) => void;
  transformerFactor: number | null;
}) {
  const onChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => setValue(register.id, e.target.value),
    [setValue, register.id],
  );

  const { delta, negative } = useMemo(() => {
    let parsed: number | null;
    try {
      parsed = value.trim() === '' ? null : Number(parseDe(value));
    } catch {
      parsed = null;
    }
    const lastValue = state?.last_reading_value ? Number(state.last_reading_value) : null;
    const rawDelta = parsed !== null && lastValue !== null ? parsed - lastValue : null;
    const d =
      rawDelta !== null && transformerFactor !== null ? rawDelta * transformerFactor : rawDelta;
    const neg = d !== null && d < 0 && !register.accepts_deliveries;
    return { delta: d, negative: neg };
  }, [value, state, transformerFactor, register.accepts_deliveries]);

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-baseline gap-2">
        <span className="text-body font-semibold text-label">{register.label}</span>
        {isObisCode(register.obis_code) ? (
          <code className="num rounded-badge bg-fill px-1.5 py-0.5 text-caption text-tertiary">
            {register.obis_code}
          </code>
        ) : null}
        <span className="text-caption text-tertiary">
          letzter Stand:{' '}
          {state?.last_reading_value
            ? `${formatDe(state.last_reading_value)} ${register.unit}`
            : '—'}
          {statePending ? ' (ausstehend)' : ''}
          {state?.last_reading_at ? ` · ${formatDateTimeDe(state.last_reading_at)}` : ''}
        </span>
      </div>
      <div className="flex items-stretch gap-2">
        <TextField
          label={<span className="normal-case">{register.unit}</span>}
          type="text"
          inputMode="decimal"
          pattern="[0-9.,]+"
          value={value}
          onChange={onChange}
          placeholder="leer = nicht erfassen"
          numeric
          inputClassName="text-headline"
        />
      </div>
      {delta !== null ? (
        <div
          className={cx(
            'mx-auto w-fit rounded-full px-3 py-1 text-caption font-semibold',
            negative ? 'bg-danger/15 text-danger' : 'bg-success/15 text-success',
          )}
        >
          {negative ? '⚠ ' : '+'}
          {formatDe(delta)} {register.unit}
        </div>
      ) : null}
    </div>
  );
});
