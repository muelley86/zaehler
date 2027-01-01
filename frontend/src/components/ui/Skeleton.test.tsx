import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { PageSkeleton } from './Skeleton';

describe('PageSkeleton', () => {
  it('meldet das Laden für Vorleseprogramme', () => {
    render(<PageSkeleton />);
    expect(screen.getByRole('status', { name: 'Wird geladen' })).toBeInTheDocument();
  });
});
