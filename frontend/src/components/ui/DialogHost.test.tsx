import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useNavigate } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { DialogHost } from './DialogHost';
import { askConfirm, askText, showMessage, type ConfirmOptions } from './dialogs';
import { Sheet } from './Sheet';

const DELETE: ConfirmOptions = {
  title: 'Eintrag löschen?',
  confirmLabel: 'Löschen',
  destructive: true,
};

function renderHost(extra?: React.ReactNode) {
  return render(
    <MemoryRouter>
      {extra}
      <DialogHost />
    </MemoryRouter>,
  );
}

function ask(options: ConfirmOptions) {
  let answer!: Promise<boolean>;
  act(() => {
    answer = askConfirm(options);
  });
  return answer;
}

describe('askConfirm', () => {
  it('bestätigt', async () => {
    renderHost();
    const answer = ask(DELETE);
    await userEvent.click(screen.getByRole('button', { name: 'Löschen' }));
    await expect(answer).resolves.toBe(true);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it.each(['Abbrechen', 'Escape'])('%s lehnt ab', async (way) => {
    renderHost();
    const answer = ask(DELETE);
    if (way === 'Escape') await userEvent.keyboard('{Escape}');
    else await userEvent.click(screen.getByRole('button', { name: way }));
    await expect(answer).resolves.toBe(false);
  });

  it('zeigt einen Fehler im offenen Dialog und lässt es erneut versuchen', async () => {
    const run = vi.fn().mockRejectedValueOnce(new Error('weg')).mockResolvedValueOnce(undefined);
    renderHost();
    const answer = ask({ ...DELETE, run, errorText: 'Löschen fehlgeschlagen.' });
    await userEvent.click(screen.getByRole('button', { name: 'Löschen' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Löschen fehlgeschlagen.');

    await userEvent.click(screen.getByRole('button', { name: 'Löschen' }));
    await expect(answer).resolves.toBe(true);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('bleibt offen, solange die Handlung läuft', async () => {
    let finish: () => void = () => {};
    renderHost();
    const answer = ask({ ...DELETE, run: () => new Promise((resolve) => (finish = resolve)) });
    await userEvent.click(screen.getByRole('button', { name: 'Löschen' }));
    await userEvent.keyboard('{Escape}');
    await userEvent.click(screen.getByRole('button', { name: 'Schließen' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    finish();
    await expect(answer).resolves.toBe(true);
  });

  it('stellt zwei Rückfragen nacheinander', async () => {
    renderHost();
    const first = ask(DELETE);
    const second = ask({ ...DELETE, title: 'Zweite?' });
    expect(screen.getByRole('dialog', { name: 'Eintrag löschen?' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Löschen' }));
    await expect(first).resolves.toBe(true);
    expect(await screen.findByRole('dialog', { name: 'Zweite?' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Abbrechen' }));
    await expect(second).resolves.toBe(false);
  });

  it('Escape schließt nur den Dialog, nicht den darunter', async () => {
    const closeSheet = vi.fn();
    renderHost(
      <Sheet open onClose={closeSheet} title="Darunter">
        Inhalt
      </Sheet>,
    );
    const answer = ask(DELETE);
    await userEvent.keyboard('{Escape}');
    await expect(answer).resolves.toBe(false);
    expect(closeSheet).not.toHaveBeenCalled();
    await userEvent.keyboard('{Escape}');
    expect(closeSheet).toHaveBeenCalledTimes(1);
  });

  it('gibt das Scrollen erst frei, wenn der letzte Dialog zu ist', async () => {
    const { rerender } = renderHost(
      <Sheet open onClose={() => {}} title="Darunter">
        Inhalt
      </Sheet>,
    );
    const answer = ask(DELETE);
    // Der untere Dialog schließt zuerst.
    rerender(
      <MemoryRouter>
        <DialogHost />
      </MemoryRouter>,
    );
    expect(document.documentElement.style.overflow).toBe('hidden');
    await userEvent.click(screen.getByRole('button', { name: 'Löschen' }));
    await answer;
    await waitFor(() => expect(document.documentElement.style.overflow).toBe(''));
  });

  it('ein Seitenwechsel bricht die Rückfrage ab', async () => {
    function Leave() {
      const navigate = useNavigate();
      return <button onClick={() => void navigate('/mehr')}>Weg</button>;
    }
    renderHost(<Leave />);
    const answer = ask(DELETE);
    await userEvent.click(screen.getByRole('button', { name: 'Weg' }));
    await expect(answer).resolves.toBe(false);
  });
});

describe('Seitenwechsel, während die Handlung läuft', () => {
  function Leave() {
    const navigate = useNavigate();
    return <button onClick={() => void navigate('/mehr')}>Weg</button>;
  }

  it('die Antwort kommt erst mit dem Ergebnis', async () => {
    renderHost(<Leave />);
    let finish!: () => void;
    const run = () => new Promise<void>((resolve) => (finish = resolve));
    const answer = ask({ ...DELETE, run });
    await userEvent.click(screen.getByRole('button', { name: 'Löschen' }));
    await userEvent.click(screen.getByRole('button', { name: 'Weg' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    finish();
    await expect(answer).resolves.toBe(true);
  });

  it('ein Fehler erscheint als eigene Meldung', async () => {
    renderHost(<Leave />);
    let fail!: () => void;
    const run = () => new Promise<void>((_, reject) => (fail = () => reject(new Error('kaputt'))));
    const answer = ask({ ...DELETE, run, errorText: 'Löschen fehlgeschlagen.' });
    await userEvent.click(screen.getByRole('button', { name: 'Löschen' }));
    await userEvent.click(screen.getByRole('button', { name: 'Weg' }));
    fail();
    await expect(answer).resolves.toBe(false);
    expect(
      await screen.findByRole('dialog', { name: 'Eintrag löschen?' }),
    ).toHaveAccessibleDescription(/\S/);
  });
});

describe('askText', () => {
  it('sperrt den Knopf, bis die Mindestlänge erreicht ist', async () => {
    renderHost();
    let answer!: Promise<string | null>;
    act(() => {
      answer = askText({
        title: 'Passwort',
        label: 'Neues Passwort',
        confirmLabel: 'Setzen',
        type: 'password',
        minLength: 12,
      });
    });
    const field = screen.getByLabelText('Neues Passwort');
    await waitFor(() => expect(field).toHaveFocus());
    await userEvent.type(field, 'zu kurz');
    expect(screen.getByRole('button', { name: 'Setzen' })).toBeDisabled();
    await userEvent.type(field, ' aber jetzt{Enter}');
    await expect(answer).resolves.toBe('zu kurz aber jetzt');
  });

  it('liefert null bei Abbruch', async () => {
    renderHost();
    let answer!: Promise<string | null>;
    act(() => {
      answer = askText({ title: 'Name', label: 'Name', confirmLabel: 'Speichern' });
    });
    await userEvent.click(screen.getByRole('button', { name: 'Abbrechen' }));
    await expect(answer).resolves.toBeNull();
  });
});

describe('showMessage', () => {
  it('steht, bis man sie schließt', async () => {
    renderHost();
    let closed!: Promise<void>;
    act(() => {
      closed = showMessage({ title: 'Offline', text: 'Abmelden ist offline nicht möglich.' });
    });
    expect(screen.getByText('Abmelden ist offline nicht möglich.')).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await closed;
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
