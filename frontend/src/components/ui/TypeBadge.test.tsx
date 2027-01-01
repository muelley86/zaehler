import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';

import { TypeBadge } from './TypeBadge';

describe('TypeBadge', () => {
  it('zeigt für Wasser den Tropfen (lucide Droplet)', () => {
    const { container } = render(<TypeBadge type="water" />);
    const badge = screen.getByRole('img', { name: 'Wasser' });
    expect(badge).toHaveClass('bg-water/15', 'text-water');
    expect(container.querySelector('svg.lucide-droplet')).toBeInTheDocument();
  });

  it('zeigt für Heizung das Thermometer (lucide Thermometer)', () => {
    const { container } = render(<TypeBadge type="heating" />);
    const badge = screen.getByRole('img', { name: 'Heizung' });
    expect(badge).toHaveClass('bg-oil/15', 'text-oil');
    expect(container.querySelector('svg.lucide-thermometer')).toBeInTheDocument();
  });

  it('zeigt für Strom den Blitz (lucide Zap)', () => {
    const { container } = render(<TypeBadge type="electricity" />);
    const badge = screen.getByRole('img', { name: 'Strom' });
    expect(badge).toHaveClass('bg-electricity/15', 'text-electricity');
    expect(container.querySelector('svg.lucide-zap')).toBeInTheDocument();
  });
});
