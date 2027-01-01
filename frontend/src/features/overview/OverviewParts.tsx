/** Gemeinsame Bausteine von Übersicht, „Monate“ und „Verbrauch“: Filter, Hinweise, Leerzustände. */

import type { ReactNode } from 'react';
import { Filter, Plus } from 'lucide-react';
import { Link } from 'react-router';

import { Button, Card, EmptyState } from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import { DashboardFilters } from '@/features/dashboard/DashboardFilters';
import type { DashboardFiltersState } from '@/features/dashboard/useDashboardFilters';

import type { Selection, SelectionState } from './useSelection';

/** Über der Tabelle im Wortlaut des Berichts: fehlende Rechte, nicht fehlende Ablesungen. */
const PARTIAL_SUMS =
  'Als Erfasser werden nur Messstellen mit Zugriff einbezogen — die Summen können unvollständig sein.';

export function SelectionFilters({
  filter,
  selection,
  extra,
}: {
  filter: DashboardFiltersState;
  selection: Selection;
  /** Steht in derselben Zeile wie die Filter. */
  extra?: ReactNode;
}) {
  return (
    <DashboardFilters
      filters={filter.filters}
      options={selection.options}
      virtualAvailable={selection.virtualAvailable}
      activeCount={filter.activeCount}
      chips={selection.chips}
      onChange={filter.setFilters}
      onReset={filter.reset}
      extra={extra}
    />
  );
}

export function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <Card>
      <div className="space-y-3">
        <p role="alert" className="text-body text-danger">
          {message}
        </p>
        <Button variant="tinted" size="sm" onClick={onRetry}>
          Erneut versuchen
        </Button>
      </div>
    </Card>
  );
}

/** Die Liste am Handy zeigt keine Summen. */
const PARTIAL_LIST = 'Du siehst nur Messstellen, auf die du Zugriff hast.';

export function PartialHint({ list = false }: { list?: boolean }) {
  return (
    <div
      role="note"
      className="rounded-card border-hairline border-border bg-fill/60 px-4 py-3 text-caption text-secondary"
    >
      {list ? PARTIAL_LIST : PARTIAL_SUMS}
    </div>
  );
}

export function SelectionNotice({ state }: { state: Exclude<SelectionState, 'ready'> }) {
  const isAdmin = useAuth().me?.role === 'admin';
  if (state === 'noMatch') {
    return (
      <EmptyState icon={<Filter size={32} />} title="Keine Messstellen entsprechen dem Filter" />
    );
  }
  return (
    <EmptyState
      icon={<Plus size={32} />}
      title="Noch keine Messstellen"
      description={
        isAdmin
          ? 'Lege deine erste Strom-, Gas- oder Wasser-Messstelle an.'
          : 'Für dich ist noch keine Messstelle freigegeben. Bitte wende dich an einen Admin.'
      }
      action={
        isAdmin ? (
          <Link
            to="/admin/messstellen"
            className="inline-flex min-h-10 items-center text-body font-semibold text-primary-deep hover:underline"
          >
            Messstelle anlegen
          </Link>
        ) : undefined
      }
    />
  );
}
