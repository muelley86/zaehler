import { useState } from 'react';
import type { InputHTMLAttributes } from 'react';

const MIN_DATE = '1900-01-01';
const MAX_DATE = '2199-12-31';

function isPlausible(value: string): boolean {
  return value === '' || (value >= MIN_DATE && value <= MAX_DATE);
}

/**
 * Schlanker `<input type="date">`-Wrapper mit App-Styling. Zuvor inline in
 * Dashboard/Erfassungen dupliziert, jetzt geteilt (u.a. vom globalen
 * Datumsbereich-Widget genutzt).
 *
 * Beim Eintippen meldet der Browser auch Zwischenstände wie das Jahr 0202. Sie
 * bleiben im Feld, erst ein plausibles Jahr geht an `onChange`.
 */
export function DateInput({
  value,
  onChange,
  ...rest
}: {
  value: string;
  onChange: (s: string) => void;
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'>) {
  const [draft, setDraft] = useState<string | null>(null);

  function handleChange(next: string) {
    const plausible = isPlausible(next);
    setDraft(plausible ? null : next);
    if (plausible) onChange(next);
  }

  return (
    <input
      type="date"
      min={MIN_DATE}
      max={MAX_DATE}
      value={draft ?? value}
      onChange={(e) => handleChange(e.target.value)}
      onBlur={() => setDraft(null)}
      className="num rounded-pill border-hairline border-border bg-fill px-3 py-1.5 text-body text-label outline-hidden focus:border-primary focus:bg-surface-solid md:text-body-sm"
      {...rest}
    />
  );
}
