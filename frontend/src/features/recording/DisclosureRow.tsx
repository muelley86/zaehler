import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

import { cx } from '@/components/ui';

interface DisclosureRowProps {
  icon: ReactNode;
  label: string;
  /** Steht auch zugeklappt da. */
  value: string;
  /** Weicht vom Üblichen ab und muss ohne Aufklappen auffallen. */
  highlighted?: boolean;
  children: ReactNode;
}

/** Zeile, die ihren Wert zeigt und beim Antippen das Feld dazu aufklappt. */
export function DisclosureRow(props: DisclosureRowProps) {
  const { icon, label, value, highlighted = false, children } = props;
  const [open, setOpen] = useState(false);
  const contentId = useId();
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? contentId : undefined}
        onClick={() => setOpen(!open)}
        className={cx(
          'flex min-h-11 w-full items-center gap-2.5 rounded-pill px-2 text-left text-body transition-colors',
          highlighted ? 'bg-primary-soft text-primary-deep' : 'text-label hover:bg-fill',
        )}
      >
        <span aria-hidden className={highlighted ? undefined : 'text-tertiary'}>
          {icon}
        </span>
        <span className="font-semibold">{label}</span>{' '}
        <span
          className={cx(
            'num min-w-0 flex-1 truncate text-right',
            highlighted ? 'font-semibold' : 'text-secondary',
          )}
        >
          {value}
        </span>
        <ChevronDown
          size={18}
          aria-hidden
          className={cx('shrink-0 transition-transform duration-150', open && 'rotate-180')}
        />
      </button>
      {open ? (
        <div id={contentId} className="px-2 pt-2 pb-4">
          {children}
        </div>
      ) : null}
    </div>
  );
}
