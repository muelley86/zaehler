import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';

import { LargeTitle } from './LargeTitle';

describe('LargeTitle', () => {
  it('rendert Titel, Aktionen und Untertitel', () => {
    render(
      <LargeTitle title="Erfassungen" trailing={<button>CSV</button>} subtitle="42 Einträge" />,
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Erfassungen' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'CSV' })).toBeInTheDocument();
    expect(screen.getByText('42 Einträge')).toBeInTheDocument();
  });

  it('bleibt auf dem Desktop beim Scrollen oben stehen, mobil nicht', () => {
    render(<LargeTitle title="Dashboard" />);
    const bar = screen.getByTestId('page-title');
    expect(bar).toHaveClass('md:sticky', 'md:top-0');
    expect(bar).not.toHaveClass('sticky');
  });

  it('klebt nicht, wenn sticky abgeschaltet ist', () => {
    render(<LargeTitle title="Messstelle" sticky={false} />);
    expect(screen.getByTestId('page-title')).not.toHaveClass('md:sticky');
  });

  it('reicht eine zusätzliche Klasse durch', () => {
    render(<LargeTitle title="Dashboard" className="extra" />);
    expect(screen.getByTestId('page-title')).toHaveClass('extra');
  });

  it('setzt den Titel des Browser-Tabs und räumt ihn wieder auf', () => {
    document.title = 'Zählerstand';
    const { rerender, unmount } = render(<LargeTitle title="Messstellen" />);
    expect(document.title).toBe('Messstellen – Zählerstand');
    rerender(<LargeTitle title="Benutzer" />);
    expect(document.title).toBe('Benutzer – Zählerstand');
    unmount();
    expect(document.title).toBe('Zählerstand');
  });
});
