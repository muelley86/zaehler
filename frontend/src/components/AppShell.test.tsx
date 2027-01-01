/**
 * Tests fuer die App-Shell: Versions-Indikator unter dem App-Namen,
 * fixierte Sidebar und rollenabhaengige Navigation.
 *
 * Vite injiziert ``__APP_VERSION__`` zur Build-Zeit aus
 * ``.release-please-manifest.json``. In Tests wird derselbe Mechanismus
 * via ``vite.config.ts::define`` verwendet, sodass das Symbol auch in
 * jsdom verfuegbar ist.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';

import { renderWithRouter } from '@/tests/render';

import { AppShell } from './AppShell';

const { authState, onlineState, logout } = vi.hoisted(() => ({
  logout: vi.fn(),
  authState: { role: 'admin', can_billing: false },
  onlineState: { pendingCount: 0 },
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
    isOnline: true,
    pendingCount: onlineState.pendingCount,
    oldestPendingAt: null,
    syncPhase: 'idle',
    lastSyncAt: null,
    runSyncNow: vi.fn(),
  }),
}));

function renderShell() {
  return renderWithRouter(
    <AppShell>
      <div>content</div>
    </AppShell>,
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
  });

  it('enthält keinen Zeitraum, der steht bei den Filtern der Seiten', () => {
    renderShell();
    expect(screen.queryByTestId(/global-date-range/)).not.toBeInTheDocument();
  });

  it('meldet einen gescheiterten Logout statt nichts zu tun', async () => {
    logout.mockRejectedValueOnce(new Error('Netzwerkfehler'));
    const alert = vi.spyOn(window, 'alert').mockImplementation(() => undefined);
    renderShell();

    fireEvent.click(screen.getByTestId('sidebar-logout'));

    await waitFor(() =>
      expect(alert).toHaveBeenCalledWith(expect.stringContaining('Abmelden fehlgeschlagen')),
    );
    alert.mockRestore();
  });

  it('zeigt die Version im Sidebar-Kopf direkt unter dem App-Namen', () => {
    renderShell();
    const lockup = within(screen.getByTestId('app-sidebar')).getByTestId('logo-lockup');
    const versionEl = within(lockup).getByTestId('sidebar-version');
    // Muss mit "v" beginnen — kann "vdev" im Test-Setup oder eine echte
    // Versionsnummer sein. Wir verlassen uns nicht auf die genaue Form.
    expect(versionEl.textContent).toMatch(/^v\S+/);
    expect(lockup).toHaveTextContent(/^Zählerstandv\S+/);
  });

  it('zeigt die Version auch im mobilen Header unter dem App-Namen', () => {
    renderShell();
    const lockup = within(screen.getByTestId('app-mobile-header')).getByTestId('logo-lockup');
    expect(within(lockup).getByTestId('mobile-version').textContent).toMatch(/^v\S+/);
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
    expect(footer.getByTestId('sidebar-profile')).toHaveAttribute('href', '/mehr');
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
    expect(screen.queryByRole('link', { name: 'Neue Erfassung' })).not.toBeInTheDocument();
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
    expect(screen.getByRole('link', { name: 'Neue Erfassung' })).toBeInTheDocument();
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
