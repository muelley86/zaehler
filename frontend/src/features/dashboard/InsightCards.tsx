/**
 * Auffällige Verbrauchs-Abweichungen ggü. der Vorperiode
 * (`dashboardMetrics.ts::selectDeviationInsights`). Ab `MAX_VISIBLE` Einträgen
 * eingeklappt, ein Umschalter zeigt den Rest.
 */

import { useId, useState } from 'react';
import { TrendingDown, TrendingUp } from 'lucide-react';

import { Section } from '@/components/ui';
import { formatDe } from '@/lib/format';
import type { FlowDirection } from '@/lib/types';
import type { DeviationInsight } from './dashboardMetrics';

const DIRECTION_LABEL: Record<FlowDirection, string> = {
  bezug: 'Bezug',
  einspeisung: 'Einspeisung',
};

const MAX_VISIBLE = 8;

function DeviationRow({ insight }: { insight: DeviationInsight }) {
  const deltaText = formatDe(insight.deltaPct, {
    signDisplay: 'exceptZero',
    maximumFractionDigits: 1,
  });
  const text = `${insight.name}: ${deltaText} % ${DIRECTION_LABEL[insight.direction]} gegenüber Vorzeitraum (${formatDe(insight.previous)} → ${formatDe(insight.current)} ${insight.unit})`;
  const Icon = insight.deltaPct > 0 ? TrendingUp : TrendingDown;
  return (
    <li className="flex items-start gap-3 p-4">
      <Icon size={16} className="mt-0.5 shrink-0 text-tertiary" aria-hidden />
      <div className="flex-1 text-body text-label">{text}</div>
    </li>
  );
}

export function DeviationsCard({ insights }: { insights: DeviationInsight[] }) {
  const [expanded, setExpanded] = useState(false);
  const listId = useId();

  if (insights.length === 0) {
    return (
      <Section>
        <p className="p-4 text-body text-secondary">Keine Auffälligkeiten im Zeitraum.</p>
      </Section>
    );
  }

  const hasMore = insights.length > MAX_VISIBLE;
  const visible = expanded ? insights : insights.slice(0, MAX_VISIBLE);
  return (
    <Section>
      <ul id={listId} className="divide-y divide-separator">
        {visible.map((insight) => (
          <DeviationRow
            key={`${insight.mpId}::${insight.unit}::${insight.direction}`}
            insight={insight}
          />
        ))}
      </ul>
      {hasMore ? (
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          aria-controls={listId}
          className="w-full border-t border-separator p-3 text-center text-caption font-semibold text-primary-deep"
        >
          {expanded ? 'weniger anzeigen' : `+${insights.length - MAX_VISIBLE} weitere`}
        </button>
      ) : null}
    </Section>
  );
}
