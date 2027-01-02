import { useId, type ReactNode } from 'react';

/** Abschnitt unter dem Formular der Spalte. */
export function ColumnSection({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="space-y-2">
      <h3 id={id} className="text-headline text-label">
        {title}
      </h3>
      {children}
    </section>
  );
}
