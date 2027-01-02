/**
 * Routing-Test: die Rolle `reader` darf nichts erfassen. `/erfassen` leitet auf
 * `/` um; `/sync` bleibt offen (offene Erfassungen muessen sich auch dort noch
 * abarbeiten lassen). Ein QR-Kurzlink `/q/:token` fuehrt den Leser zu den
 * Erfassungen der zugeordneten Messstelle, ohne Zuordnung auf `/`.
 */

import { http, HttpResponse } from 'msw';
import { MemoryRouter, useLocation } from 'react-router';
import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { server } from '@/tests/server';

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
vi.mock('@/features/overview/OverviewPage', () => ({
  OverviewPage: () => <div>uebersicht-seite</div>,
}));
vi.mock('@/features/recording/RecordPage', () => ({
  RecordPage: () => <div>erfassen-seite</div>,
}));
vi.mock('@/features/readings/ReadingsListPage', () => ({
  ReadingsListPage: () => <div>erfassungen-seite</div>,
}));
vi.mock('@/features/analysis/AnalysisPage', () => ({
  AnalysisPage: () => <div>auswertungen-seite</div>,
}));
vi.mock('@/features/offline/PendingSyncPage', () => ({
  PendingSyncPage: () => <div>sync-seite</div>,
}));

import { App } from '@/App';
import { WIDE_QUERY } from '@/lib/useMediaQuery';
import { FilterPrefsProvider } from '@/features/prefs/FilterPrefsProvider';

function LocationProbe() {
  const { pathname, search } = useLocation();
  return (
    <>
      <div data-testid="pfad">{pathname}</div>
      <div data-testid="query">{search}</div>
    </>
  );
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
    expect(await screen.findByText('uebersicht-seite')).toBeInTheDocument();
    expect(screen.getByTestId('pfad')).toHaveTextContent(/^\/$/);
    expect(screen.queryByText('erfassen-seite')).not.toBeInTheDocument();
  });

  it('zeigt einem Leser unter /auswertungen die Seite mit den drei Ansichten', async () => {
    renderAt('/auswertungen?ansicht=bericht');
    expect(await screen.findByText('auswertungen-seite')).toBeInTheDocument();
  });

  it('fuehrt einen Leser von /q/:token zu den Erfassungen der zugeordneten Messstelle', async () => {
    const tokens: string[] = [];
    server.use(
      http.get('/api/v1/qr-tokens/:token/resolve', ({ params }) => {
        tokens.push(String(params.token));
        return HttpResponse.json({ measuring_point_id: 7, can_assign: false });
      }),
    );
    renderAt('/q/k7mp3x9f');
    expect(await screen.findByText('erfassungen-seite')).toBeInTheDocument();
    expect(screen.getByTestId('pfad')).toHaveTextContent(/^\/erfassungen$/);
    expect(screen.getByTestId('query')).toHaveTextContent(/^\?mp=7$/);
    expect(tokens).toEqual(['K7MP3X9F']);
    expect(screen.queryByText('erfassen-seite')).not.toBeInTheDocument();
  });

  it('leitet einen Leser bei einem nicht zugeordneten QR-Code auf / um', async () => {
    server.use(
      http.get('/api/v1/qr-tokens/:token/resolve', () =>
        HttpResponse.json({ measuring_point_id: null, can_assign: false }),
      ),
    );
    renderAt('/q/K7MP3X9F');
    expect(await screen.findByText('uebersicht-seite')).toBeInTheDocument();
    expect(screen.getByTestId('pfad')).toHaveTextContent(/^\/$/);
  });

  it('leitet einen Leser bei einem unbekannten QR-Code auf / um', async () => {
    server.use(
      http.get('/api/v1/qr-tokens/:token/resolve', () =>
        HttpResponse.json({ title: 'Token not found', status: 404 }, { status: 404 }),
      ),
    );
    renderAt('/q/K7MP3X9F');
    expect(await screen.findByText('uebersicht-seite')).toBeInTheDocument();
    expect(screen.getByTestId('pfad')).toHaveTextContent(/^\/$/);
  });

  it('fragt bei einem ungueltigen Token-Format nichts ab und leitet auf / um', async () => {
    let requests = 0;
    server.use(
      http.get('/api/v1/qr-tokens/:token/resolve', () => {
        requests += 1;
        return HttpResponse.json({ measuring_point_id: 7, can_assign: false });
      }),
    );
    renderAt('/q/zu-kurz');
    expect(await screen.findByText('uebersicht-seite')).toBeInTheDocument();
    expect(requests).toBe(0);
  });

  it('schickt einen Erfasser von /q/:token weiterhin zum Erfassen', async () => {
    mockMe.role = 'recorder';
    renderAt('/q/k7mp3x9f');
    expect(await screen.findByText('erfassen-seite')).toBeInTheDocument();
    expect(screen.getByTestId('pfad')).toHaveTextContent(/^\/erfassen$/);
    expect(screen.getByTestId('query')).toHaveTextContent(/^\?token=K7MP3X9F$/);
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

describe('App — /erfassen ab 1200 px', () => {
  beforeEach(() => {
    mockMe.role = 'recorder';
    vi.spyOn(window, 'matchMedia').mockImplementation((query) =>
      Object.assign(new EventTarget(), {
        matches: query === WIDE_QUERY,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
      }),
    );
  });
  afterEach(() => {
    mockMe.role = 'reader';
    vi.restoreAllMocks();
  });

  it.each([
    ['/erfassen', ''],
    ['/erfassen?ansicht=liste', ''],
    ['/erfassen?mp=7&monat=2026-12', '?mp=7&monat=2026-12'],
    ['/erfassen?token=K7MP3X9F', '?token=K7MP3X9F'],
    ['/q/k7mp3x9f', '?token=K7MP3X9F'],
  ])('%s landet auf der Übersicht mit „%s“', async (path, query) => {
    renderAt(path);
    expect(await screen.findByText('uebersicht-seite')).toBeInTheDocument();
    expect(screen.getByTestId('pfad').textContent).toBe('/');
    expect(screen.getByTestId('query').textContent).toBe(query);
  });
});

it('führt nach der erzwungenen 2FA-Einrichtung in die App statt auf die Einrichtungsseite', async () => {
  renderAt('/2fa-einrichten');
  expect(await screen.findByText('uebersicht-seite')).toBeInTheDocument();
  expect(screen.getByTestId('pfad')).toHaveTextContent(/^\/$/);
});
