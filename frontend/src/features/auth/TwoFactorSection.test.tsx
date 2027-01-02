/**
 * Backup-Codes neu generieren verlangt Re-Authentisierung (Passwort +
 * 2FA-/Backup-Code) — ein entwendetes Session-Cookie allein reicht nicht.
 */

import { http, HttpResponse } from 'msw';
import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { answerDialog } from '@/tests/dialogs';
import { renderWithRouter } from '@/tests/render';
import { server } from '@/tests/server';
import { TwoFactorSection } from './TwoFactorSection';

const authState = vi.hoisted(() => ({ enabled: true, forced: false }));
const refresh = vi.fn().mockResolvedValue(undefined);

vi.mock('@/features/auth/auth-context', () => ({
  useAuth: () => ({
    me: {
      id: 1,
      username: 'admin',
      email: null,
      role: 'admin' as const,
      is_active: true,
      force_password_change: false,
      totp_enabled: authState.enabled,
      must_setup_totp: authState.forced,
      can_assign_qr_tokens: false,
      can_billing: false,
      last_login_at: null,
    },
    refresh,
  }),
}));

afterEach(() => {
  vi.restoreAllMocks();
  refresh.mockClear();
  authState.enabled = true;
  authState.forced = false;
});

describe('TwoFactorSection — Backup-Codes neu generieren', () => {
  it('sendet Passwort und Code und zeigt danach die neuen Codes', async () => {
    let body: unknown = null;
    server.use(
      http.get('/api/v1/auth/2fa/status', () =>
        HttpResponse.json({ enabled: true, backup_codes_remaining: 3 }),
      ),
      http.post('/api/v1/auth/2fa/backup-codes/regenerate', async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ backup_codes: ['aaaa-bbbb-cccc-dddd'] });
      }),
    );

    renderWithRouter(<TwoFactorSection />);
    fireEvent.click(await screen.findByText('Backup-Codes neu generieren'));
    await answerDialog('Neue Backup-Codes erzeugen?', 'Weiter');
    fireEvent.change(await screen.findByLabelText('Aktuelles Passwort'), {
      target: { value: 'geheim-12345' },
    });
    fireEvent.change(screen.getByLabelText('2FA-Code oder Backup-Code'), {
      target: { value: ' 123456 ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Neu generieren' }));

    expect(await screen.findByText('aaaa-bbbb-cccc-dddd')).toBeInTheDocument();
    expect(body).toEqual({ current_password: 'geheim-12345', code: '123456' });

    // Die Codes gibt es nur einmal: ein Escape aus Versehen darf sie nicht verwerfen.
    // Erst das Passwort-Formular davor ganz abbauen, sonst hört es noch mit.
    await act(async () => {});
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.getByText('aaaa-bbbb-cccc-dddd')).toBeInTheDocument();
  });

  it('zeigt den Fehler des Servers bei falschem Code', async () => {
    server.use(
      http.get('/api/v1/auth/2fa/status', () =>
        HttpResponse.json({ enabled: true, backup_codes_remaining: 3 }),
      ),
      http.post('/api/v1/auth/2fa/backup-codes/regenerate', () =>
        HttpResponse.json(
          { type: 'about:blank', title: 'Invalid TOTP / backup code', status: 400 },
          { status: 400, headers: { 'content-type': 'application/problem+json' } },
        ),
      ),
    );

    renderWithRouter(<TwoFactorSection />);
    fireEvent.click(await screen.findByText('Backup-Codes neu generieren'));
    await answerDialog('Neue Backup-Codes erzeugen?', 'Weiter');
    fireEvent.change(await screen.findByLabelText('Aktuelles Passwort'), {
      target: { value: 'x' },
    });
    fireEvent.change(screen.getByLabelText('2FA-Code oder Backup-Code'), {
      target: { value: '000000' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Neu generieren' }));

    expect(await screen.findByText('Der Code ist falsch.')).toBeInTheDocument();
  });
});

describe('TwoFactorSection — Einrichten', () => {
  it('lädt das Konto bei erzwungener Einrichtung erst neu, wenn die nur einmal gezeigten Codes geschlossen sind', async () => {
    authState.enabled = false;
    authState.forced = true;
    server.use(
      http.get('/api/v1/auth/2fa/status', () =>
        HttpResponse.json({ enabled: false, backup_codes_remaining: 0 }),
      ),
      http.post('/api/v1/auth/2fa/setup', () =>
        HttpResponse.json({ secret: 'ABC', otpauth_uri: 'x', qr_png_base64: '' }),
      ),
      http.post('/api/v1/auth/2fa/activate', () =>
        HttpResponse.json({ backup_codes: ['aaaa-bbbb-cccc-dddd'] }),
      ),
    );
    renderWithRouter(<TwoFactorSection />);
    fireEvent.click(await screen.findByText('2FA jetzt einrichten'));
    fireEvent.change(await screen.findByLabelText('6-stelliger Code aus der App'), {
      target: { value: '123456' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Aktivieren' }));
    expect(await screen.findByText('aaaa-bbbb-cccc-dddd')).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Codes gespeichert/ }));
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
