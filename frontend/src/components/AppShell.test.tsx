/**
 * Tests fuer die App-Shell: fixierte Leiste, rollenabhaengige Navigation,
 * Kopfzeile mit Zurueck und Suche per Tastatur.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, within } from '@testing-library/react';

import { useLocation, useNavigationType } from 'react-router';

import { renderWithRouter } from '@/tests/render';

import { AppShell } from './AppShell';

const { authState, onlineState, logout } = vi.hoisted(() => ({
  logout: vi.fn(),
  authState: { role: 'admin', can_billing: false },
  onlineState: { pendingCount: 0, isOnline: true },
}));

vi.mock('@/features/auth/auth-context', () => ({
  useAuth: () => ({
    me: {
      id: 1,
      username: 'tester',
      role: authState.role,
      is_active: true,
      can_billing: authState.can_billing,
    },
    loading: false,
    login: vi.fn(),
    logout,
    refresh: vi.fn(),
  }),
}));

vi.mock('@/features/offline/offline-context', () => ({
  useOnlineStatus: () => ({
    isOnline: onlineState.isOnline,
    pendingCount: onlineState.pendingCount,
    oldestPendingAt: null,
    syncPhase: 'idle',
    lastSyncAt: null,
    runSyncNow: vi.fn(),
  }),
}));

function renderShell(path = '/') {
  return renderWithRouter(
    <AppShell>
      <div>content</div>
    </AppShell>,
    { initialEntries: [path] },
  );
}

function hrefs(): string[] {
  return screen.queryAllByRole('link').map((a) => a.getAttribute('href') ?? '');
}

describe('AppShell', () => {
  beforeEach(() => {
    authState.role = 'admin';
    authState.can_billing = false;
    onlineState.pendingCount = 0;
    onlineState.isOnline = true;
  });

  it('zeigt den Zeitraum im Menü über „Übersicht“, auf jeder Seite', () => {
    renderShell('/mehr');
    const range = screen.getByTestId('global-date-range-rail');
    const home = within(screen.getByTestId('sidebar-nav')).getByRole('link', { name: /Übersicht/ });
    expect(range.compareDocumentPosition(home)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it.each(['/erfassungen', '/auswertungen', '/admin/messstellen/7'])(
    'zeigt ihn am Handy unter der Kopfzeile: %s',
    (path) => {
      renderShell(path);
      const bar = screen.getByTestId('global-date-range-mobile');
      expect(screen.getByTestId('app-mobile-header').compareDocumentPosition(bar)).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING,
      );
    },
  );

  it.each(['/', '/erfassen', '/mehr', '/admin/messstellen'])(
    'lässt ihn am Handy weg, wo er nichts bewirkt: %s',
    (path) => {
      renderShell(path);
      expect(screen.queryByTestId('global-date-range-mobile')).not.toBeInTheDocument();
    },
  );

  it('meldet einen gescheiterten Logout statt nichts zu tun', async () => {
    logout.mockRejectedValueOnce(new Error('Netzwerkfehler'));
    renderShell();

    fireEvent.click(screen.getByTestId('sidebar-logout'));

    expect(
      await screen.findByRole('dialog', { name: 'Abmelden fehlgeschlagen' }),
    ).toBeInTheDocument();
  });

  it('zeigt die Version nur in der Leiste, unter dem Namen der App', () => {
    renderShell();
    const version = screen.getByText(`v${__APP_VERSION__}`);
    expect(version).toHaveAttribute('data-testid', 'sidebar-version');
    expect(screen.getByTestId('app-sidebar')).toContainElement(version);
    expect(version.previousElementSibling).toHaveTextContent('Zählerstand');
  });

  it('zeigt fünf Reiter, einem Leser vier', () => {
    const { unmount } = renderShell();
    expect(within(screen.getByTestId('app-tabbar')).getAllByRole('link')).toHaveLength(5);
    unmount();
    authState.role = 'reader';
    renderShell();
    expect(within(screen.getByTestId('app-tabbar')).getAllByRole('link')).toHaveLength(4);
  });

  it.each(['/mehr', '/admin/messstellen/7', '/sync'])('färbt auf %s den Reiter Mehr', (path) => {
    renderShell(path);
    const active = within(screen.getByTestId('app-tabbar'))
      .getAllByRole('link')
      .filter((a) => a.getAttribute('aria-current') === 'page');
    expect(active.map((a) => a.textContent)).toEqual(['Mehr']);
  });

  it.each([{ metaKey: true }, { ctrlKey: true }])('öffnet die Suche mit %o + K', (modifier) => {
    renderShell();
    const handled = !fireEvent.keyDown(document.body, { key: 'k', ...modifier });
    expect(handled).toBe(true);
    expect(screen.getByRole('dialog', { name: 'Suche' })).toBeInTheDocument();
  });

  it('öffnet keine zweite Ebene, solange ein Dialog offen ist', () => {
    renderWithRouter(
      <AppShell>
        <div role="dialog" aria-label="Bearbeiten" />
      </AppShell>,
    );
    fireEvent.keyDown(document.body, { key: 'k', metaKey: true });
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
  });

  it.each(['app-tabbar', 'sidebar-nav'])(
    '„Erfassen“ ersetzt das offene Formular, statt den Verlauf zu verlängern (%s)',
    (bar) => {
      const visited: string[] = [];
      function Probe() {
        const { pathname, search } = useLocation();
        visited.push(`${useNavigationType()} ${pathname}${search}`);
        return null;
      }
      renderWithRouter(
        <AppShell>
          <Probe />
        </AppShell>,
        { initialEntries: ['/erfassen?mp=2'] },
      );
      fireEvent.click(within(screen.getByTestId(bar)).getByRole('link', { name: 'Erfassen' }));
      expect(visited.at(-1)).toBe('REPLACE /erfassen');
    },
  );

  it('zeigt Zurück auf Unterseiten, nicht auf Hauptseiten', () => {
    const { unmount } = renderShell('/admin/messstellen');
    expect(screen.getByRole('button', { name: 'Zurück' })).toBeInTheDocument();
    unmount();
    renderShell('/erfassungen');
    expect(screen.queryByRole('button', { name: 'Zurück' })).not.toBeInTheDocument();
  });

  it('macht auf Erfassen in der Kopfzeile Platz für den QR-Knopf', () => {
    const { unmount } = renderShell('/erfassen');
    expect(screen.queryByTestId('mobile-search')).not.toBeInTheDocument();
    unmount();
    renderShell('/erfassungen');
    expect(screen.getByTestId('mobile-search')).toBeInTheDocument();
  });

  it('sperrt Abmelden offline', () => {
    onlineState.isOnline = false;
    renderShell();
    expect(screen.getByTestId('sidebar-logout')).toBeDisabled();
  });

  it('fixiert die Sidebar auf Fensterhöhe, nur die Navigation scrollt', () => {
    renderShell();
    expect(screen.getByTestId('app-sidebar')).toHaveClass('md:sticky', 'md:top-0', 'md:h-dvh');
    expect(screen.getByTestId('sidebar-nav')).toHaveClass('min-h-0', 'flex-1', 'overflow-y-auto');
  });

  it('hält Profil und Abmelden im festen Sidebar-Fuß, außerhalb der scrollenden Navigation', () => {
    renderShell();
    const footer = within(screen.getByTestId('sidebar-footer'));
    const nav = within(screen.getByTestId('sidebar-nav'));
    const profile = footer.getByRole('link', { name: /^tester\s*– Profil & Einstellungen$/ });
    expect(profile).toHaveAttribute('href', '/mehr');
    expect(footer.getByRole('button', { name: 'Abmelden' })).toBeInTheDocument();
    expect(nav.queryByTestId('sidebar-logout')).not.toBeInTheDocument();
  });

  it('führt in der Sidebar nur über die Profilzeile zu den Einstellungen', () => {
    renderShell();
    const sidebar = within(screen.getByTestId('app-sidebar'));
    const toSettings = sidebar
      .getAllByRole('link')
      .filter((a) => a.getAttribute('href') === '/mehr');
    expect(toSettings).toHaveLength(1);
    expect(toSettings[0]).toHaveAttribute('data-testid', 'sidebar-profile');
  });

  it('zeigt einem Leser keinen Erfassen-Eintrag', () => {
    authState.role = 'reader';
    renderShell();
    expect(hrefs()).not.toContain('/erfassen');
    expect(screen.queryByRole('link', { name: 'Erfassen' })).not.toBeInTheDocument();
  });

  it('zeigt einem Leser Erfassungen und Auswertungen in Sidebar und Tab-Bar', () => {
    authState.role = 'reader';
    renderShell();
    const tabbar = within(screen.getByTestId('app-tabbar'));
    expect(hrefs()).toContain('/erfassungen');
    expect(hrefs()).toContain('/auswertungen');
    expect(tabbar.getByRole('link', { name: /Erfassungen/ })).toBeInTheDocument();
    expect(tabbar.getByRole('link', { name: /Auswertungen/ })).toBeInTheDocument();
  });

  it('zeigt einem Leser den Sync-Eintrag bei offenen Erfassungen', () => {
    authState.role = 'reader';
    onlineState.pendingCount = 2;
    renderShell();
    expect(screen.getByTestId('sidebar-sync')).toBeInTheDocument();
  });

  it('zeigt einem Erfasser weiterhin Erfassen', () => {
    authState.role = 'recorder';
    renderShell();
    expect(hrefs()).toContain('/erfassen');
    const tabbar = within(screen.getByTestId('app-tabbar'));
    expect(tabbar.getByRole('link', { name: 'Erfassen' })).toBeInTheDocument();
  });

  it.each(['recorder', 'reader'])(
    'zeigt einem %s mit Merkmal Abrechnung den Eintrag Abrechnung',
    (role) => {
      authState.role = role;
      authState.can_billing = true;
      renderShell();
      const link = screen.getByTestId('sidebar-billing');
      expect(link).toHaveAttribute('href', '/admin/abrechnungskreise');
      expect(link).toHaveTextContent('Abrechnung');
      expect(hrefs()).not.toContain('/admin');
    },
  );

  it('zeigt ohne Merkmal Abrechnung keinen Abrechnungs-Eintrag', () => {
    authState.role = 'reader';
    renderShell();
    expect(screen.queryByTestId('sidebar-billing')).not.toBeInTheDocument();
  });

  it('zeigt einem Admin nur Verwaltung, keinen eigenen Abrechnungs-Eintrag', () => {
    authState.can_billing = true;
    renderShell();
    expect(hrefs()).toContain('/admin');
    expect(screen.queryByTestId('sidebar-billing')).not.toBeInTheDocument();
  });
});
