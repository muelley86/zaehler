import { cx } from './cx';

const ROW_COUNT = 6;

/** Ein Platzhalter-Block in der Form des Inhalts, der noch lädt. */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cx('animate-pulse rounded-pill bg-fill', className)} />;
}

function RowBlocks() {
  return Array.from({ length: ROW_COUNT }, (_, i) => <Skeleton key={i} className="h-14 w-full" />);
}

/** Platzhalter für Listenzeilen, wenn Titel und Filter schon stehen. */
export function ListSkeleton() {
  return (
    <div role="status" aria-label="Wird geladen" className="space-y-3">
      <RowBlocks />
    </div>
  );
}

/** Platzhalter für eine ganze Seite: Titelzeile und Listenzeilen. */
export function PageSkeleton() {
  return (
    <div role="status" aria-label="Wird geladen" className="space-y-3">
      <Skeleton className="mb-5 h-8 w-48 max-w-full" />
      <RowBlocks />
    </div>
  );
}
