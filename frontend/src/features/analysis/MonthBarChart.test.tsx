import { cloneElement, type ReactElement } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { MonthBarChart } from './MonthBarChart';

// jsdom misst nichts: Das Diagramm bekommt eine feste Größe.
vi.mock('recharts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('recharts')>()),
  ResponsiveContainer: ({
    children,
  }: {
    children: ReactElement<{ width: number; height: number }>;
  }) => cloneElement(children, { width: 600, height: 300 }),
}));

const BARS = [
  { month: '2026-01', value: 1234.5 },
  { month: '2026-02', value: null },
];

describe('MonthBarChart', () => {
  it('beschriftet die Achsen deutsch', () => {
    const { container } = render(<MonthBarChart bars={BARS} unit="kWh" />);

    expect(container).toHaveTextContent('Jan. 26');
    expect(container).toHaveTextContent('1.400');
  });

  it('nennt beim Zeigen den Monat und den Verbrauch mit Einheit', async () => {
    const { container } = render(<MonthBarChart bars={BARS} unit="kWh" />);
    const surface = container.querySelector('.recharts-wrapper');
    if (!surface) throw new Error('Diagramm fehlt');

    fireEvent.mouseMove(surface, { clientX: 150, clientY: 100 });

    expect(await screen.findByText('Januar 2026')).toBeInTheDocument();
    expect(container).toHaveTextContent('Verbrauch : 1.234,5 kWh');
  });
});
