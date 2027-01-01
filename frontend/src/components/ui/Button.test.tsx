import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Button } from './Button';

describe('Button', () => {
  it('färbt nur den Hauptknopf gelb mit dunkler Schrift', () => {
    render(
      <>
        <Button variant="filled">Speichern</Button>
        <Button>Filter</Button>
      </>,
    );
    expect(screen.getByRole('button', { name: 'Speichern' })).toHaveClass(
      'bg-action',
      'text-on-action',
    );
    const other = screen.getByRole('button', { name: 'Filter' });
    expect(other).toHaveClass('bg-fill', 'text-label');
    expect(other).not.toHaveClass('bg-action');
  });

  it('bleibt auch klein am Handy gut antippbar', () => {
    render(<Button size="sm">CSV</Button>);
    expect(screen.getByRole('button', { name: 'CSV' })).toHaveClass('h-10', 'md:h-8');
  });
});
