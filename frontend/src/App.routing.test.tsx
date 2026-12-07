/**
 * Routing-Test: die Rolle `reader` darf nichts erfassen. `/erfassen` und
 * `/q/:token` leiten auf `/` um; `/sync` bleibt offen (offene Erfassungen
 * muessen sich auch dort noch abarbeiten lassen).
 */

import { MemoryRouter, useLocation } from 'react-router';
import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { mockMe } = vi.hoisted(() => ({
  mockMe: {
    id: 1,
    username: 'leser',
    email: null,
    role: 'reader',
    is_active: true,
    force_password_change: false,
    totp_enabled: false,
    can_assign_qr_tokens: false,
    can_billing: false,
    last_login_at: null,
  },
}));

vi.mock('@/features/auth/auth-context', () => ({
  useAuth: () => ({
    me: mockMe,
    loading: false,
    login: vi.fn(),
    verifyTotp: vi.fn(),
    logout: vi.fn(),
    refresh: vi.fn(),
  }),
}));

// Seitenkoerper stubben: getestet wird nur das Routing.
vi.mock('@/features/dashboard/DashboardPage', () => ({
  DashboardPage: () => <div>dashboard-seite</div>,
}));
vi.mock('@/features/readings/RecordReadingPage', () => ({
  RecordReadingPage: () => <div>erfassen-seite</div>,
}));
vi.mock('@/features/offline/PendingSyncPage', () => ({
  PendingSyncPage: () => <div>sync-seite</div>,
}));

import { App } from '@/App';
import { FilterPrefsProvider } from '@/features/prefs/FilterPrefsProvider';

function LocationProbe() {
  const { pathname } = useLocation();
  return <div data-testid="pfad">{pathname}</div>;
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <FilterPrefsProvider>
        <App />
      </FilterPrefsProvider>
      <LocationProbe />
    </MemoryRouter>,
  );
}

describe('App — Routing fuer reader', () => {
  afterEach(() => {
    mockMe.role = 'reader';
  });

  it('leitet einen Leser von /erfassen auf / um', async () => {
    renderAt('/erfassen');
    expect(await screen.findByText('dashboard-seite')).toBeInTheDocument();
    expect(screen.getByTestId('pfad')).toHaveTextContent(/^\/$/);
    expect(screen.queryByText('erfassen-seite')).not.toBeInTheDocument();
  });

  it('leitet einen Leser von /q/K7MP3X9F auf / um', async () => {
    renderAt('/q/K7MP3X9F');
    expect(await screen.findByText('dashboard-seite')).toBeInTheDocument();
    expect(screen.getByTestId('pfad')).toHaveTextContent(/^\/$/);
  });

  it('laesst einen Leser /sync oeffnen', async () => {
    renderAt('/sync');
    expect(await screen.findByText('sync-seite')).toBeInTheDocument();
    expect(screen.getByTestId('pfad')).toHaveTextContent(/^\/sync$/);
  });

  it('laesst einen Erfasser /erfassen oeffnen', async () => {
    mockMe.role = 'recorder';
    renderAt('/erfassen');
    expect(await screen.findByText('erfassen-seite')).toBeInTheDocument();
  });
});
