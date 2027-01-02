/** Abweichungen: Zeile, Umschalter ab neun Einträgen und Leertext. */

import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

import type { DeviationInsight } from './dashboardMetrics';
import { DeviationsCard } from './InsightCards';

function deviation(overrides: Partial<DeviationInsight> = {}): DeviationInsight {
  return {
    kind: 'deviation',
    mpId: 2,
    name: 'Strom Haus',
    unit: 'kWh',
    direction: 'bezug',
    current: 150,
    previous: 100,
    deltaPct: 50,
    ...overrides,
  };
}

describe('DeviationsCard', () => {
  it('rendert eine deviation-Zeile mit Vorzeichen, Richtung und Werten', () => {
    render(<DeviationsCard insights={[deviation()]} />);
    expect(
      screen.getByText('Strom Haus: +50 % Bezug gegenüber Vorzeitraum (100 → 150 kWh)'),
    ).toBeInTheDocument();
  });

  it('zeigt ab 9 Einträgen einen Umschalter, der den Rest ein- und wieder ausblendet', () => {
    const insights = Array.from({ length: 9 }, (_, i) =>
      deviation({ mpId: i + 1, name: `MP ${i + 1}` }),
    );
    render(<DeviationsCard insights={insights} />);
    expect(screen.queryByText(/^MP 9:/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '+1 weitere' }));
    expect(screen.getByText(/^MP 9:/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'weniger anzeigen' }));
    expect(screen.queryByText(/^MP 9:/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '+1 weitere' })).toBeInTheDocument();
  });

  it('zeigt einen Leertext, wenn nichts auffällig ist', () => {
    render(<DeviationsCard insights={[]} />);
    expect(screen.getByText('Keine Auffälligkeiten im Zeitraum.')).toBeInTheDocument();
  });
});
