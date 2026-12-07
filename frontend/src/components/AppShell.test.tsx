/**
 * Test fuer den Versions-Indikator im Sidebar-Footer.
 *
 * Vite injiziert ``__APP_VERSION__`` zur Build-Zeit aus
 * ``.release-please-manifest.json``. In Tests wird derselbe Mechanismus
 * via ``vite.config.ts::define`` verwendet, sodass das Symbol auch in
 * jsdom verfuegbar ist.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';

import { renderWithRouter } from '@/tests/render';

import { AppShell } from './AppShell';

const { authState, onlineState } = vi.hoisted(() => ({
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
    logout: vi.fn(),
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

  it('zeigt den Versions-Indikator im Sidebar-Footer', () => {
    renderWithRouter(
      <AppShell>
        <div>content</div>
      </AppShell>,
    );
    const versionEl = screen.getByTestId('sidebar-version');
    expect(versionEl).toBeInTheDocument();
    // Muss mit "v" beginnen — kann "vdev" im Test-Setup oder eine echte
    // Versionsnummer sein. Wir verlassen uns nicht auf die genaue Form.
    expect(versionEl.textContent).toMatch(/^v\S+/);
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
