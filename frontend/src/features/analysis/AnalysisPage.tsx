/**
 * Auswertungen: drei Ansichten unter einer Adresse. Nur die gezeigte ist eingehängt
 * und lädt. Die Filter von „Monate“ und „Verbrauch“ liegen hier, damit sie den
 * Wechsel auch ohne „Filter merken“ überstehen; „Bericht“ hat eigene.
 */

import { Link, useSearchParams } from 'react-router';

import { LargeTitle } from '@/components/ui';
import { cx } from '@/components/ui/cx';
import { useDashboardFilters } from '@/features/dashboard/useDashboardFilters';
import { ReportsPage } from '@/features/reports/ReportsPage';

import { ConsumptionView } from './ConsumptionView';
import { MonthsView } from './MonthsView';

const VIEW_PARAM = 'ansicht';
const MONTHS = { id: 'monate', label: 'Monate' } as const;
const VIEWS = [
  MONTHS,
  { id: 'verbrauch', label: 'Verbrauch' },
  { id: 'bericht', label: 'Bericht' },
] as const;

type ViewId = (typeof VIEWS)[number]['id'];

function searchFor(params: URLSearchParams, view: ViewId): string {
  const next = new URLSearchParams(params);
  if (view === MONTHS.id) next.delete(VIEW_PARAM);
  else next.set(VIEW_PARAM, view);
  return next.toString();
}

function ViewSwitch({ current, params }: { current: ViewId; params: URLSearchParams }) {
  return (
    <nav
      aria-label="Ansicht"
      className="grid max-w-md grid-cols-3 gap-1 rounded-card border-hairline border-border bg-fill p-1"
    >
      {VIEWS.map(({ id, label }) => {
        const active = id === current;
        return (
          <Link
            key={id}
            to={{ search: searchFor(params, id) }}
            aria-current={active ? 'page' : undefined}
            className={cx(
              'flex min-h-10 items-center justify-center rounded-pill text-body-sm transition-colors',
              active
                ? 'bg-primary-fill font-bold text-white'
                : 'font-medium text-secondary hover:bg-fill-strong hover:text-label',
            )}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

export function AnalysisPage() {
  const [params] = useSearchParams();
  const filter = useDashboardFilters();
  const wanted = params.get(VIEW_PARAM);
  const view = (VIEWS.find(({ id }) => id === wanted) ?? MONTHS).id;

  return (
    <div className="min-h-full bg-bg">
      <div className="space-y-5 p-4 pb-12 md:p-7">
        {/* Klebend läge der Titel über dem klebenden Kopf der Monatstabelle. */}
        <LargeTitle title="Auswertungen" sticky={false} />
        <ViewSwitch current={view} params={params} />
        {view === 'monate' ? <MonthsView filter={filter} /> : null}
        {view === 'verbrauch' ? <ConsumptionView filter={filter} /> : null}
        {view === 'bericht' ? <ReportsPage /> : null}
      </div>
    </div>
  );
}
