/** Balken je Monat. Nur per `lazy` aus `TypeMonthBars` laden, sonst wandert Recharts mit. */

import { memo } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipValueType,
} from 'recharts';

import { monthLabel } from '@/features/overview/monthWindow';
import { formatDe } from '@/lib/format';
import { useChartTheme } from '@/lib/useChartTheme';

import type { MonthBar } from './monthlyByType';

const MARGIN = { top: 8, right: 8, bottom: 0, left: 0 } as const;
const MAX_BAR_WIDTH = 48;
const BAR_RADIUS: [number, number, number, number] = [3, 3, 0, 0];

const tickFmt = new Intl.DateTimeFormat('de-DE', { month: 'short', year: '2-digit' });
const monthTick = (month: string): string => tickFmt.format(new Date(`${month}-01T00:00`));
const valueTick = (value: number): string => formatDe(value);
const tooltipLabel = (label: ReactNode): ReactNode =>
  typeof label === 'string' ? monthLabel(label) : label;

const tooltipStyle = (theme: ReturnType<typeof useChartTheme>): CSSProperties => ({
  backgroundColor: theme.tooltipBg,
  border: `1px solid ${theme.tooltipBorder}`,
  borderRadius: 10,
  color: theme.label,
});

interface MonthBarChartProps {
  bars: MonthBar[];
  unit: string;
}

const formatter =
  (unit: string) =>
  (value: TooltipValueType | undefined): [string, string] => [
    typeof value === 'number' ? `${formatDe(value)} ${unit}` : '',
    'Verbrauch',
  ];

export const MonthBarChart = memo(function MonthBarChart({ bars, unit }: MonthBarChartProps) {
  const theme = useChartTheme();
  const tick = { fontSize: 12, fill: theme.axis };
  return (
    <ResponsiveContainer width="100%" height="100%">
      {/* Ohne eigenen Fokus: Das Diagramm ist ausgeblendet, vorgelesen wird die Tabelle. */}
      <BarChart data={bars} margin={MARGIN} accessibilityLayer={false}>
        <CartesianGrid vertical={false} stroke={theme.grid} />
        <XAxis
          dataKey="month"
          tick={tick}
          stroke={theme.axis}
          tickFormatter={monthTick}
          minTickGap={12}
        />
        <YAxis
          tick={tick}
          stroke={theme.axis}
          tickFormatter={valueTick}
          width="auto"
          axisLine={false}
          tickLine={false}
        />
        <Tooltip
          cursor={{ fill: theme.grid, opacity: 0.4 }}
          contentStyle={tooltipStyle(theme)}
          itemStyle={{ color: theme.label }}
          formatter={formatter(unit)}
          labelFormatter={tooltipLabel}
        />
        <Bar
          dataKey="value"
          fill={theme.palette[0] ?? theme.axis}
          maxBarSize={MAX_BAR_WIDTH}
          radius={BAR_RADIUS}
          isAnimationActive={false}
        />
      </BarChart>
    </ResponsiveContainer>
  );
});
