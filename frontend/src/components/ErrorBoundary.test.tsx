/** Ein Darstellungsfehler zeigt eine Meldung statt einer weißen Seite. */

import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ErrorBoundary } from './ErrorBoundary';

function Broken(): never {
  throw new Error('interner Text');
}

describe('ErrorBoundary', () => {
  beforeEach(() => {
    // React protokolliert den abgefangenen Fehler; im Testlauf wäre das nur Lärm.
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('zeigt den Inhalt, solange nichts scheitert', () => {
    render(<ErrorBoundary>Inhalt</ErrorBoundary>);
    expect(screen.getByText('Inhalt')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('meldet den Fehler verständlich, ohne den technischen Text', () => {
    render(
      <ErrorBoundary>
        <Broken />
      </ErrorBoundary>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Diese Seite lässt sich gerade nicht anzeigen',
    );
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(screen.queryByText(/interner Text/)).toBeNull();
  });

  it('bietet Neuladen und den Weg zur Übersicht an', () => {
    const reload = vi.fn();
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, reload, assign });
    render(
      <ErrorBoundary>
        <Broken />
      </ErrorBoundary>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Neu laden' }));
    expect(reload).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Zur Übersicht' }));
    expect(assign).toHaveBeenCalledWith('/');
  });

  it('versucht es auf einer anderen Seite von selbst wieder', () => {
    const { rerender } = render(
      <ErrorBoundary resetKey="a">
        <Broken />
      </ErrorBoundary>,
    );
    rerender(<ErrorBoundary resetKey="a">Andere Seite</ErrorBoundary>);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    rerender(<ErrorBoundary resetKey="b">Andere Seite</ErrorBoundary>);
    expect(screen.getByText('Andere Seite')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
