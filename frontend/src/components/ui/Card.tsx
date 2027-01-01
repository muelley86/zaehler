import type { ReactNode } from 'react';

import { cx } from './cx';

/** Abgegrenzte Fläche. `solid` setzt den Grund für Karten, die selbst auf einer Fläche liegen. */
export function Card({
  children,
  className,
  padded = true,
  solid = false,
}: {
  children: ReactNode;
  className?: string;
  padded?: boolean;
  solid?: boolean;
}) {
  return (
    <div
      className={cx(
        'rounded-card border-hairline border-border',
        solid ? 'bg-surface-solid' : 'bg-surface',
        padded && 'p-5',
        className,
      )}
    >
      {children}
    </div>
  );
}
