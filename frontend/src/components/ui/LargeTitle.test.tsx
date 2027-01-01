import { useState } from 'react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';

import { PageHeaderContext } from '@/components/shell/page-header-context';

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

/** Kopfzeile wie im Rahmen: zwei Ziele, in die die Seite Titel und Aktion zeichnet. */
function Shell({ children }: { children: ReactNode }) {
  const [title, setTitle] = useState<HTMLElement | null>(null);
  const [action, setAction] = useState<HTMLElement | null>(null);
  return (
    <PageHeaderContext value={{ title, action }}>
      <header data-testid="kopf">
        <div ref={setTitle} />
        <div ref={setAction} />
      </header>
      <main>{children}</main>
    </PageHeaderContext>
  );
}

function mockViewport(desktop: boolean) {
  const original = window.matchMedia.bind(window);
  vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
    ...original(query),
    matches: desktop,
  }));
}

describe('LargeTitle im Rahmen', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('steht am Handy als einzige h1 in der Kopfzeile, samt Aktion', () => {
    mockViewport(false);
    render(
      <Shell>
        <LargeTitle title="Erfassen" headerAction={<button>QR</button>} />
      </Shell>,
    );
    const header = within(screen.getByTestId('kopf'));
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(header.getByRole('heading', { level: 1, name: 'Erfassen' })).toBeInTheDocument();
    expect(header.getByRole('button', { name: 'QR' })).toBeInTheDocument();
    expect(screen.queryByTestId('page-title')).not.toBeInTheDocument();
  });

  it('lässt Aktionen und Untertitel am Handy auf der Seite', () => {
    mockViewport(false);
    render(
      <Shell>
        <LargeTitle title="Import" subtitle="Aus Excel" trailing={<button>CSV</button>} />
      </Shell>,
    );
    const page = within(screen.getByTestId('page-title'));
    expect(page.getByText('Aus Excel')).toBeInTheDocument();
    expect(page.getByRole('button', { name: 'CSV' })).toBeInTheDocument();
  });

  it('steht ab 768 px auf der Seite, ohne die Handy-Aktion', () => {
    mockViewport(true);
    render(
      <Shell>
        <LargeTitle title="Erfassen" headerAction={<button>QR</button>} />
      </Shell>,
    );
    expect(
      within(screen.getByTestId('page-title')).getByRole('heading', { level: 1 }),
    ).toHaveTextContent('Erfassen');
    expect(screen.queryByRole('button', { name: 'QR' })).not.toBeInTheDocument();
  });
});
