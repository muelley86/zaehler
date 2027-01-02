/** Abmelden darf nicht übertragene Erfassungen nie ohne Rückfrage verwerfen. */

import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { answerDialog } from '@/tests/dialogs';
import { renderWithRouter } from '@/tests/render';

import { useLogoutFlow } from './useLogoutFlow';

const { logout, countOpen, online } = vi.hoisted(() => ({
  logout: vi.fn(),
  countOpen: vi.fn(),
  online: { value: true },
}));

vi.mock('./auth-context', () => ({ useAuth: () => ({ me: { id: 1 }, logout }) }));
vi.mock('@/features/offline/offline-context', () => ({
  useOnlineStatus: () => ({ isOnline: online.value }),
}));
vi.mock('@/lib/offline/outbox', () => ({ countOpen }));

function LogoutButton() {
  const flow = useLogoutFlow();
  return <button onClick={() => void flow()}>Abmelden</button>;
}

function startLogout() {
  renderWithRouter(<LogoutButton />);
  fireEvent.click(screen.getByRole('button', { name: 'Abmelden' }));
}

beforeEach(() => {
  logout.mockReset().mockResolvedValue(undefined);
  countOpen.mockReset().mockResolvedValue(0);
  online.value = true;
});

describe('useLogoutFlow', () => {
  it('meldet ohne offene Erfassungen direkt ab', async () => {
    startLogout();
    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('bleibt angemeldet, wenn die Rückfrage abgelehnt wird', async () => {
    countOpen.mockResolvedValue(2);
    startLogout();
    expect(await screen.findByText(/^2 Erfassungen sind noch nicht übertragen/)).toBeVisible();
    await answerDialog('Abmelden und verwerfen?', 'Abbrechen');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(logout).not.toHaveBeenCalled();
  });

  it('meldet nach der Bestätigung ab', async () => {
    countOpen.mockResolvedValue(1);
    startLogout();
    await answerDialog('Abmelden und verwerfen?', 'Abmelden und verwerfen');
    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
  });

  it('meldet offline gar nicht ab', async () => {
    online.value = false;
    startLogout();
    expect(await screen.findByRole('dialog', { name: 'Offline nicht möglich' })).toBeVisible();
    expect(logout).not.toHaveBeenCalled();
  });
});
