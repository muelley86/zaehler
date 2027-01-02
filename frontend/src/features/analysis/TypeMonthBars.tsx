/**
 * Verbrauch je Monat für eine Zählerart: je Einheit und Richtung ein eigenes
 * Diagramm. Recharts lädt erst hier; dieselben Werte stehen als Tabelle für
 * Vorleseprogramme daneben.
 */

import { Suspense, lazy, useMemo, useState } from 'react';

import { Pill, Section, Skeleton } from '@/components/ui';
import { monthLabel } from '@/features/overview/monthWindow';
import { formatDe } from '@/lib/format';
import { TYPE_LABELS } from '@/lib/meterLabels';
import type { DashboardMeasuringPoint, MeterType } from '@/lib/types';

import {
  monthAxis,
  monthlyByType,
  presentTypes,
  withGaps,
  type MonthBar,
  type MonthlyGroup,
} from './monthlyByType';

const MonthBarChart = lazy(() =>
  import('./MonthBarChart').then((m) => ({ default: m.MonthBarChart })),
);

/** Mehr fehlende Monate werden nur gezählt. */
const MAX_NAMED_GAPS = 3;

interface TypeMonthBarsProps {
  items: DashboardMeasuringPoint[];
  from: string | null;
  to: string | null;
}

export function TypeMonthBars({ items, from, to }: TypeMonthBarsProps) {
  const [chosen, setChosen] = useState<MeterType | null>(null);
  const types = useMemo(() => presentTypes(items), [items]);
  // Nimmt ein Filter die gewählte Art weg, gilt wieder die erste.
  const type = types.find((t) => t === chosen) ?? types[0];
  const charts = useMemo(() => {
    const groups = type ? monthlyByType(items, type) : [];
    const axis = monthAxis(from, to, groups);
    return groups.map((group) => ({ group, bars: withGaps(group.months, axis) }));
  }, [items, type, from, to]);

  return (
    <div className="space-y-4">
      {types.length > 1 ? <TypeChoice types={types} selected={type} onSelect={setChosen} /> : null}
      {type && charts.length > 0 ? (
        <>
          {charts.map(({ group, bars }) => (
            <GroupBars
              key={`${group.direction}|${group.unit}`}
              title={titleOf(type, group)}
              unit={group.unit}
              bars={bars}
            />
          ))}
          <p className="px-1 text-caption text-tertiary">
            Ein Monat zählt nur, soweit er abgelesen ist. Verrechnete Messstellen sind nicht
            enthalten.
          </p>
        </>
      ) : (
        <Section>
          <p className="p-4 text-body text-secondary">
            Keine Monatswerte im Zeitraum. Verrechnete Messstellen zählen hier nicht mit.
          </p>
        </Section>
      )}
    </div>
  );
}

interface TypeChoiceProps {
  types: MeterType[];
  selected: MeterType | undefined;
  onSelect: (type: MeterType) => void;
}

function TypeChoice({ types, selected, onSelect }: TypeChoiceProps) {
  return (
    <div role="group" aria-label="Zählerart der Balken" className="flex flex-wrap gap-2">
      {types.map((type) => (
        <Pill key={type} active={type === selected} onClick={() => onSelect(type)}>
          {TYPE_LABELS[type]}
        </Pill>
      ))}
    </div>
  );
}

function titleOf(type: MeterType, { direction, unit }: MonthlyGroup): string {
  return [TYPE_LABELS[type], direction === 'einspeisung' ? 'Einspeisung' : null, unit]
    .filter(Boolean)
    .join(' · ');
}

/** Im Diagramm sehen 0 und „keine Daten“ gleich aus, deshalb steht es dabei. */
function gapNote(bars: MonthBar[]): string | null {
  const gaps = bars.filter(({ value }) => value === null);
  if (gaps.length === 0) return null;
  if (gaps.length > MAX_NAMED_GAPS) return `${gaps.length} Monate ohne Daten`;
  return `Ohne Daten: ${gaps.map(({ month }) => monthLabel(month)).join(', ')}`;
}

function GroupBars({ title, unit, bars }: { title: string; unit: string; bars: MonthBar[] }) {
  return (
    <Section header={<h3>{title}</h3>} footer={gapNote(bars)}>
      <div className="relative p-3 md:p-5">
        <div aria-hidden className="h-56 md:h-72">
          <Suspense fallback={<Skeleton className="h-full w-full" />}>
            <MonthBarChart bars={bars} unit={unit} />
          </Suspense>
        </div>
        <div className="sr-only">
          <table>
            <caption>{title} je Monat</caption>
            <thead>
              <tr>
                <th scope="col">Monat</th>
                <th scope="col">Verbrauch</th>
              </tr>
            </thead>
            <tbody>
              {bars.map(({ month, value }) => (
                <tr key={month}>
                  <th scope="row">{monthLabel(month)}</th>
                  <td>{value === null ? 'keine Daten' : `${formatDe(value)} ${unit}`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Section>
  );
}
