/** Untermenü der Verwaltung: alle Bereiche, der aktive markiert. */

import { describe, expect, it, vi } from 'vitest';

// Die Sub-Navigation richtet sich nach den Rechten; hier als Admin (sieht alles).
vi.mock('@/features/auth/auth-context', () => ({
  useAuth: () => ({ me: { id: 1, username: 'admin', role: 'admin', can_billing: false } }),
}));
import { Route, Routes } from 'react-router';
import { screen, within } from '@testing-library/react';

import { renderWithRouter } from '@/tests/render';

import { AdminLayout } from './AdminLayout';
import { ADMIN_SECTIONS } from './adminNav';

function StubPage({ name }: { name: string }) {
  return <div data-testid={`stub-${name}`}>{name}</div>;
}

function harness() {
  return (
    <Routes>
      <Route path="/admin" element={<AdminLayout />}>
        <Route index element={<StubPage name="hub" />} />
        <Route path="messstellen" element={<StubPage name="messstellen" />} />
        <Route path="benutzer" element={<StubPage name="benutzer" />} />
      </Route>
    </Routes>
  );
}

describe('AdminLayout', () => {
  it('listet alle Admin-Sektionen plus Übersicht in der Sub-Sidebar', () => {
    renderWithRouter(harness(), { initialEntries: ['/admin'] });
    const sidebar = screen.getByTestId('admin-sub-sidebar');
    expect(sidebar).toBeInTheDocument();
    for (const s of ADMIN_SECTIONS) {
      expect(sidebar.querySelector(`a[href="${s.to}"]`)).not.toBeNull();
    }
    expect(sidebar.querySelector('a[href="/admin"]')).not.toBeNull();
  });

  it('markiert den aktiven Sub-NavLink', () => {
    renderWithRouter(harness(), { initialEntries: ['/admin/benutzer'] });
    const sidebar = screen.getByTestId('admin-sub-sidebar');
    const active = sidebar.querySelectorAll('a[aria-current="page"]');
    expect(active.length).toBe(1);
    expect(active[0]?.getAttribute('href')).toBe('/admin/benutzer');
  });

  it('rendert den Outlet-Content der Sub-Page', () => {
    renderWithRouter(harness(), { initialEntries: ['/admin/messstellen'] });
    expect(screen.getByTestId('stub-messstellen')).toBeInTheDocument();
  });

  it('gliedert das Untermenü in Gruppen und hat keine Reiterleiste', () => {
    renderWithRouter(harness(), { initialEntries: ['/admin'] });
    const menus = screen.getAllByRole('navigation', { name: 'Verwaltung' });
    expect(menus).toHaveLength(1);
    for (const group of ['Zähler und Standorte', 'Personen und Verträge', 'Abrechnung', 'System']) {
      expect(within(menus[0]!).getByText(group)).toBeInTheDocument();
    }
  });
});
