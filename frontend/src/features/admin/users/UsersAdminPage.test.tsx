/**
 * Test für „Filter merken" auf der Benutzer-Admin-Liste: der Rollen-Filter
 * (Alle/Admins/Erfasser/Inaktiv) wird bei aktiver Option je Seite in
 * sessionStorage gespiegelt; bei deaktivierter Option nicht (Regressions-Guard).
 */

import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { renderWithRouter } from '@/tests/render';
import { server } from '@/tests/server';

vi.mock('@/features/auth/auth-context', () => ({
  useAuth: () => ({
    me: { id: 1, username: 'admin', role: 'admin', is_active: true },
    loading: false,
    login: vi.fn(),
    logout: vi.fn(),
    refresh: vi.fn(),
  }),
}));

import { UsersAdminPage } from './UsersAdminPage';

function _mockUsers() {
  server.use(http.get('/api/v1/users', () => HttpResponse.json([])));
}

function _user(id: number, username: string, role: 'admin' | 'recorder' | 'reader') {
  return {
    id,
    username,
    email: null,
    role,
    is_active: true,
    force_password_change: false,
    totp_enabled: false,
    can_assign_qr_tokens: false,
    can_billing: false,
    last_login_at: null,
    created_at: '2024-01-01T00:00:00Z',
  };
}

afterEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
});

describe('UsersAdminPage — Rollen-Filter', () => {
  it('merkt den Filter in sessionStorage, wenn „Filter merken" aktiv ist', async () => {
    window.localStorage.setItem('filters.remember', '1');
    _mockUsers();
    const user = userEvent.setup();
    renderWithRouter(<UsersAdminPage />);

    await user.click(await screen.findByRole('button', { name: /Erfasser/ }));

    await waitFor(() =>
      expect(window.sessionStorage.getItem('filters.adminUsers.filter')).toBe('recorder'),
    );
  });

  it('persistiert nichts, wenn „Filter merken" aus ist (Default)', async () => {
    _mockUsers();
    const user = userEvent.setup();
    renderWithRouter(<UsersAdminPage />);

    const pill = await screen.findByRole('button', { name: /Erfasser/ });
    await user.click(pill);

    expect(pill).toHaveAttribute('aria-pressed', 'true'); // Filter wirkt
    expect(window.sessionStorage.getItem('filters.adminUsers.filter')).toBeNull();
  });

  it('zaehlt und filtert Leser ueber die Pill "Leser · n"', async () => {
    server.use(
      http.get('/api/v1/users', () =>
        HttpResponse.json([_user(2, 'rec1', 'recorder'), _user(3, 'lese1', 'reader')]),
      ),
    );
    const user = userEvent.setup();
    renderWithRouter(<UsersAdminPage />);

    const pill = await screen.findByRole('button', { name: 'Leser · 1' });
    await user.click(pill);

    expect(pill).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getAllByText('lese1').length).toBeGreaterThan(0);
    expect(screen.queryAllByText('rec1')).toHaveLength(0);
  });

  it('zeigt bei einem Leser keinen Zugriffs-Knopf, bei einem Recorder schon', async () => {
    server.use(
      http.get('/api/v1/users', () =>
        HttpResponse.json([_user(2, 'rec1', 'recorder'), _user(3, 'lese1', 'reader')]),
      ),
    );
    const user = userEvent.setup();
    renderWithRouter(<UsersAdminPage />);

    await screen.findAllByText('lese1');
    // Kontrolle: der Knopf existiert fuer den Recorder, sonst waere die Pruefung leer.
    expect(
      screen.getAllByRole('button', { name: 'Messstellen-Zugriff bearbeiten' }).length,
    ).toBeGreaterThan(0);
    await user.click(await screen.findByRole('button', { name: 'Leser · 1' }));
    expect(
      screen.queryByRole('button', { name: 'Messstellen-Zugriff bearbeiten' }),
    ).not.toBeInTheDocument();
  });

  it('zeigt die Abrechnungs-Markierung nur bei Nicht-Admins mit can_billing', async () => {
    server.use(
      http.get('/api/v1/users', () =>
        HttpResponse.json([
          { ..._user(3, 'lese1', 'reader'), can_billing: true },
          _user(4, 'lese2', 'reader'),
        ]),
      ),
    );
    renderWithRouter(<UsersAdminPage />);

    await screen.findAllByText('lese1');
    const withFlag = screen.getAllByTestId('user-billing-marker');
    expect(withFlag.length).toBeGreaterThan(0);
    for (const marker of withFlag) {
      expect(marker.closest('li')).toHaveTextContent('lese1');
      expect(marker.closest('li')).not.toHaveTextContent('lese2');
    }
  });

  it('legt einen Benutzer mit Rolle reader an', async () => {
    _mockUsers();
    let postBody: Record<string, unknown> | null = null;
    server.use(
      http.post('/api/v1/users', async ({ request }) => {
        postBody = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(_user(9, 'neu', 'reader'));
      }),
    );
    const user = userEvent.setup();
    renderWithRouter(<UsersAdminPage />);

    await user.click(await screen.findByRole('button', { name: 'Benutzer anlegen' }));
    await user.type(screen.getByLabelText(/Benutzername/), 'neu');
    await user.selectOptions(screen.getByLabelText('Rolle'), 'reader');
    await user.type(screen.getByLabelText(/Initial-Passwort/), 'ein-langes-passwort-1');
    await user.click(screen.getByRole('button', { name: 'Anlegen' }));

    await waitFor(() => expect(postBody).not.toBeNull());
    expect(postBody).toMatchObject({ username: 'neu', role: 'reader' });
  });
});

describe('UsersAdminPage — schnelle Handlungen', () => {
  function mockRecorder() {
    server.use(http.get('/api/v1/users', () => HttpResponse.json([_user(2, 'rec1', 'recorder')])));
  }

  it('setzt ein Passwort unverändert zurück, auch mit Leerzeichen am Rand', async () => {
    mockRecorder();
    let body: unknown = null;
    server.use(
      http.post('/api/v1/users/2/reset-password', async ({ request }) => {
        body = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    renderWithRouter(<UsersAdminPage />);
    await user.click((await screen.findAllByRole('button', { name: /Passwort zurücksetzen/ }))[0]!);
    const dialog = await screen.findByRole('dialog', { name: 'Passwort von rec1 zurücksetzen' });
    await user.type(within(dialog).getByLabelText(/Neues Passwort/), ' langes passwort ');
    await user.click(within(dialog).getByRole('button', { name: 'Zurücksetzen' }));
    await waitFor(() => expect(body).toEqual({ new_password: ' langes passwort ' }));
  });

  it('sendet kein Passwort mit weniger als zwölf Zeichen', async () => {
    mockRecorder();
    let sent = 0;
    server.use(
      http.post('/api/v1/users/2/reset-password', () => {
        sent += 1;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    renderWithRouter(<UsersAdminPage />);
    await user.click((await screen.findAllByRole('button', { name: /Passwort zurücksetzen/ }))[0]!);
    const dialog = await screen.findByRole('dialog', { name: 'Passwort von rec1 zurücksetzen' });
    await user.type(within(dialog).getByLabelText(/Neues Passwort/), 'elf-zeichen{Enter}');
    expect(within(dialog).getByRole('button', { name: 'Zurücksetzen' })).toBeDisabled();
    expect(sent).toBe(0);
  });

  it('sagt, wenn das Umschalten von „aktiv“ scheitert', async () => {
    mockRecorder();
    server.use(
      http.patch('/api/v1/users/2', () =>
        HttpResponse.json(
          { title: 'x', status: 400, detail: 'Geht gerade nicht.' },
          { status: 400 },
        ),
      ),
    );
    const user = userEvent.setup();
    renderWithRouter(<UsersAdminPage />);
    await user.click((await screen.findAllByRole('switch'))[0]!);
    const dialog = await screen.findByRole('dialog', { name: 'rec1 wurde nicht deaktiviert' });
    expect(dialog).toHaveTextContent('Geht gerade nicht.');
  });
});
