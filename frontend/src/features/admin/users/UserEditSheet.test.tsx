/**
 * Tests fuer UserEditSheet:
 *  - Rollen-Aenderung sendet PATCH
 *  - Loeschen mit Confirm sendet DELETE
 *  - Bei eigenem Konto: Rolle/Aktiv/Loeschen disabled, Self-Hint sichtbar
 *  - 409 mit `references` wird benutzerfreundlich aufbereitet
 */

import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { renderWithRouter } from '@/tests/render';
import { server } from '@/tests/server';
import type { Me, UserRead } from '@/lib/types';

import { UserEditSheet } from './UserEditSheet';

const _RECORDER: UserRead = {
  id: 5,
  username: 'recorder1',
  email: null,
  role: 'recorder',
  is_active: true,
  force_password_change: false,
  totp_enabled: false,
  can_assign_qr_tokens: false,
  can_billing: false,
  last_login_at: null,
  created_at: '2024-01-01T00:00:00Z',
};

const _ADMIN_ME: Me = {
  id: 1,
  username: 'admin',
  email: 'admin@example.com',
  role: 'admin',
  is_active: true,
  force_password_change: false,
  totp_enabled: false,
  can_assign_qr_tokens: false,
  can_billing: false,
  last_login_at: null,
};

describe('UserEditSheet', () => {
  it('schickt PATCH mit nur den geaenderten Feldern (Rolle)', async () => {
    let patchBody: Record<string, unknown> | null = null;
    server.use(
      http.patch('/api/v1/users/:id', async ({ request }) => {
        patchBody = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ ..._RECORDER, role: 'admin' });
      }),
    );

    const onSaved = vi.fn();
    const onClose = vi.fn();
    const user = userEvent.setup();
    renderWithRouter(
      <UserEditSheet user={_RECORDER} me={_ADMIN_ME} onClose={onClose} onSaved={onSaved} />,
    );

    const roleSelect = screen.getByTestId('user-edit-role-select');
    await user.selectOptions(roleSelect, 'admin');
    await user.click(screen.getByRole('button', { name: /^Speichern$/ }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(onClose).toHaveBeenCalled();
    expect(patchBody).toEqual({ role: 'admin' });
  });

  it('Loeschen mit Confirm schickt DELETE und schliesst das Sheet', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    let deleteHit = false;
    server.use(
      http.delete('/api/v1/users/:id', () => {
        deleteHit = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );

    const onSaved = vi.fn();
    const onClose = vi.fn();
    const user = userEvent.setup();
    renderWithRouter(
      <UserEditSheet user={_RECORDER} me={_ADMIN_ME} onClose={onClose} onSaved={onSaved} />,
    );

    await user.click(screen.getByTestId('user-edit-delete'));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(confirmSpy).toHaveBeenCalled();
    expect(deleteHit).toBe(true);
    expect(onClose).toHaveBeenCalled();
    confirmSpy.mockRestore();
  });

  it('Loeschen ohne Confirm sendet kein DELETE', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    let deleteHit = false;
    server.use(
      http.delete('/api/v1/users/:id', () => {
        deleteHit = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );

    const user = userEvent.setup();
    renderWithRouter(
      <UserEditSheet user={_RECORDER} me={_ADMIN_ME} onClose={() => {}} onSaved={() => {}} />,
    );
    await user.click(screen.getByTestId('user-edit-delete'));

    expect(deleteHit).toBe(false);
    confirmSpy.mockRestore();
  });

  it('zeigt benutzerfreundliche Fehlermeldung bei 409 mit references', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    server.use(
      http.delete('/api/v1/users/:id', () =>
        HttpResponse.json(
          {
            title: 'User has data references',
            status: 409,
            detail: 'Benutzer hat noch Daten.',
            references: { readings: 3, deliveries: 1, notes: 2, granted_accesses: 0 },
          },
          { status: 409 },
        ),
      ),
    );
    const user = userEvent.setup();
    renderWithRouter(
      <UserEditSheet user={_RECORDER} me={_ADMIN_ME} onClose={() => {}} onSaved={() => {}} />,
    );
    await user.click(screen.getByTestId('user-edit-delete'));

    await waitFor(() => {
      const errEl = screen.getByTestId('user-edit-error');
      expect(errEl).toHaveTextContent(/3 Erfassungen/);
      expect(errEl).toHaveTextContent(/1 Lieferungen/);
      expect(errEl).toHaveTextContent(/2 Notizen/);
      expect(errEl).toHaveTextContent(/deaktivieren/);
    });
    confirmSpy.mockRestore();
  });

  it('Bei eigenem Konto sind Rolle, Aktiv-Switch und Loeschen disabled', () => {
    const selfAsAdmin: UserRead = {
      ..._ADMIN_ME,
      created_at: '2024-01-01T00:00:00Z',
    };
    renderWithRouter(
      <UserEditSheet user={selfAsAdmin} me={_ADMIN_ME} onClose={() => {}} onSaved={() => {}} />,
    );

    expect(screen.getByTestId('user-edit-self-hint')).toBeInTheDocument();
    expect(screen.getByTestId('user-edit-role-select')).toBeDisabled();
    expect(screen.getByTestId('user-edit-delete')).toBeDisabled();
  });

  it('bietet reader als Rolle an und sendet sie', async () => {
    let patchBody: Record<string, unknown> | null = null;
    server.use(
      http.patch('/api/v1/users/:id', async ({ request }) => {
        patchBody = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ ..._RECORDER, role: 'reader' });
      }),
    );
    const onSaved = vi.fn();
    const user = userEvent.setup();
    renderWithRouter(
      <UserEditSheet user={_RECORDER} me={_ADMIN_ME} onClose={() => {}} onSaved={onSaved} />,
    );

    await user.selectOptions(screen.getByTestId('user-edit-role-select'), 'reader');
    await user.click(screen.getByRole('button', { name: /^Speichern$/ }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(patchBody).toEqual({ role: 'reader' });
  });

  it('zeigt den QR-Schalter bei reader nicht', async () => {
    const user = userEvent.setup();
    renderWithRouter(
      <UserEditSheet user={_RECORDER} me={_ADMIN_ME} onClose={() => {}} onSaved={() => {}} />,
    );
    expect(screen.getByLabelText('QR-Codes zuweisen')).toBeInTheDocument();

    await user.selectOptions(screen.getByTestId('user-edit-role-select'), 'reader');

    expect(screen.queryByLabelText('QR-Codes zuweisen')).not.toBeInTheDocument();
  });

  it('weist beim Wechsel von recorder auf reader darauf hin, dass Zuordnungen entfallen', async () => {
    const user = userEvent.setup();
    renderWithRouter(
      <UserEditSheet user={_RECORDER} me={_ADMIN_ME} onClose={() => {}} onSaved={() => {}} />,
    );
    const hint = /Die bisherigen Messstellen-Zuordnungen werden entfernt/;
    expect(screen.queryByText(hint)).not.toBeInTheDocument();

    await user.selectOptions(screen.getByTestId('user-edit-role-select'), 'reader');

    expect(screen.getByText(hint)).toBeInTheDocument();
  });

  describe('Abrechnung', () => {
    const _READER: UserRead = { ..._RECORDER, id: 7, username: 'lese1', role: 'reader' };

    async function saveAndCapture(sheetUser: UserRead, toggle: boolean, newEmail?: string) {
      let patchBody: Record<string, unknown> | null = null;
      server.use(
        http.patch('/api/v1/users/:id', async ({ request }) => {
          patchBody = (await request.json()) as Record<string, unknown>;
          return HttpResponse.json(sheetUser);
        }),
      );
      const onSaved = vi.fn();
      const user = userEvent.setup();
      renderWithRouter(
        <UserEditSheet user={sheetUser} me={_ADMIN_ME} onClose={() => {}} onSaved={onSaved} />,
      );
      if (toggle) await user.click(screen.getByLabelText('Abrechnung'));
      if (newEmail) await user.type(screen.getByLabelText(/E-Mail/), newEmail);
      await user.click(screen.getByRole('button', { name: /^Speichern$/ }));
      return { onSaved, getBody: () => patchBody };
    }

    it('setzt can_billing bei einem Leser', async () => {
      const { onSaved, getBody } = await saveAndCapture(_READER, true);

      await waitFor(() => expect(onSaved).toHaveBeenCalled());
      expect(getBody()).toEqual({ can_billing: true });
    });

    it('entzieht can_billing bei einem Leser', async () => {
      const { onSaved, getBody } = await saveAndCapture({ ..._READER, can_billing: true }, true);

      await waitFor(() => expect(onSaved).toHaveBeenCalled());
      expect(getBody()).toEqual({ can_billing: false });
    });

    it('sendet can_billing nicht, wenn der Schalter unveraendert bleibt', async () => {
      const { onSaved, getBody } = await saveAndCapture(
        { ..._READER, can_billing: true },
        false,
        'a@b.de',
      );

      await waitFor(() => expect(onSaved).toHaveBeenCalled());
      expect(getBody()).toEqual({ email: 'a@b.de' });
    });

    it('zeigt den Schalter bei recorder und admin nicht', () => {
      const { unmount } = renderWithRouter(
        <UserEditSheet user={_RECORDER} me={_ADMIN_ME} onClose={() => {}} onSaved={() => {}} />,
      );
      expect(screen.queryByLabelText('Abrechnung')).not.toBeInTheDocument();
      unmount();

      renderWithRouter(
        <UserEditSheet
          user={{ ..._RECORDER, id: 8, role: 'admin' }}
          me={_ADMIN_ME}
          onClose={() => {}}
          onSaved={() => {}}
        />,
      );
      expect(screen.queryByLabelText('Abrechnung')).not.toBeInTheDocument();
    });
  });
});
