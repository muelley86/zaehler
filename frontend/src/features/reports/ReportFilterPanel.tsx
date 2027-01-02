/** Aufklappbarer Kasten „Messstellen eingrenzen“; die Auswahlfelder kommen von der Seite. */

import { useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

import { Section, cx } from '@/components/ui';

interface ReportFilterPanelProps {
  activeCount: number;
  children: ReactNode;
}

export function ReportFilterPanel({ activeCount, children }: ReportFilterPanelProps) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <Section header="Filter">
      <button
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        aria-expanded={isOpen}
        aria-controls="reports-filter-panel"
        className="flex w-full items-center justify-between p-3 text-body-sm text-secondary"
      >
        <span className="flex items-center gap-2">
          <span>Messstellen eingrenzen</span>
          {activeCount > 0 ? (
            <span className="rounded-full bg-primary-soft px-2 py-0.5 text-caption font-semibold text-primary-deep">
              {activeCount} aktiv
            </span>
          ) : null}
        </span>
        <ChevronDown
          size={16}
          aria-hidden
          className={cx('text-tertiary transition-transform', isOpen && 'rotate-180')}
        />
      </button>
      {isOpen ? (
        <div id="reports-filter-panel" className="space-y-3 border-t border-border p-3">
          <div className="flex flex-wrap items-center gap-2">{children}</div>
        </div>
      ) : null}
    </Section>
  );
}
