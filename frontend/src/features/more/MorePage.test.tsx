/**
 * Test fuer den „Filter merken"-Schalter auf der Mehr-Seite. `useAuth` und die
 * `TwoFactorSection` (macht Mount-API-Calls) werden gemockt — Fokus liegt allein
 * auf der Verdrahtung des Switches mit dem FilterPrefs-Context.
 */

import { fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { renderWithRouter } from '@/tests/render';
import { MorePage } from './MorePage';

const { logout, authState } = vi.hoisted(() => ({
  logout: vi.fn(),
  authState: { role: 'admin', can_billing: false },
}));

vi.mock('@/features/auth/auth-context', () => ({
  useAuth: () => ({
    me: {
      username: 'admin',
      role: authState.role,
      email: null,
      can_billing: authState.can_billing,
    },
    logout,
  }),
}));
vi.mock('@/features/auth/TwoFactorSection', () => ({ TwoFactorSection: () => null }));

afterEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  vi.restoreAllMocks();
  logout.mockReset();
  authState.role = 'admin';
  authState.can_billing = false;
});

describe('MorePage — Filter merken', () => {
  it('schaltet die Praeferenz um und persistiert sie dauerhaft', () => {
    renderWithRouter(<MorePage />);

    const sw = screen.getByRole('switch', { name: 'Filter merken' });
    expect(sw).toHaveAttribute('aria-checked', 'false');

    fireEvent.click(sw);

    expect(sw).toHaveAttribute('aria-checked', 'true');
    expect(window.localStorage.getItem('filters.remember')).toBe('1');
  });
});

describe('MorePage — Abmelden', () => {
  it('meldet einen fehlgeschlagenen Logout statt still Erfolg vorzutäuschen', async () => {
    logout.mockRejectedValue(new Error('Netzwerkfehler'));
    renderWithRouter(<MorePage />);

    fireEvent.click(screen.getByText('Abmelden'));

    expect(
      await screen.findByRole('dialog', { name: 'Abmelden fehlgeschlagen' }),
    ).toBeInTheDocument();
  });
});

describe('MorePage — Version', () => {
  it('zeigt die App-Version am Ende der Seite (mobil gibt es keine Sidebar)', () => {
    renderWithRouter(<MorePage />);

    expect(screen.getByTestId('more-version')).toHaveTextContent(`v${__APP_VERSION__}`);
  });
});

describe('MorePage — Abrechnung', () => {
  it.each(['recorder', 'reader'])('zeigt einem %s mit Merkmal Abrechnung den Eintrag', (role) => {
    authState.role = role;
    authState.can_billing = true;
    renderWithRouter(<MorePage />);

    expect(screen.getByRole('link', { name: /Abrechnung/ })).toHaveAttribute(
      'href',
      '/admin/abrechnungskreise',
    );
    expect(screen.queryByRole('link', { name: /Verwaltung/ })).not.toBeInTheDocument();
  });

  it('zeigt ohne Merkmal keinen Abrechnungs-Eintrag', () => {
    authState.role = 'reader';
    renderWithRouter(<MorePage />);

    expect(screen.queryByRole('link', { name: /Abrechnung/ })).not.toBeInTheDocument();
  });

  it('zeigt einem Admin die Verwaltung statt eines eigenen Abrechnungs-Eintrags', () => {
    authState.can_billing = true;
    renderWithRouter(<MorePage />);

    expect(screen.getByRole('link', { name: /Verwaltung/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Abrechnung/ })).not.toBeInTheDocument();
  });
});

describe('MorePage — Reihenfolge', () => {
  it('führt von der Verwaltung über die Einstellungen zum Abmelden und zur Version', () => {
    const { container } = renderWithRouter(<MorePage />);
    const text = container.textContent ?? '';
    const order = [
      'Verwaltung',
      'Darstellung',
      'Filter merken',
      'Synchronisierung',
      'Passwort ändern',
      'Abmelden',
      'self-hosted',
    ].map((t) => text.indexOf(t));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });
});
