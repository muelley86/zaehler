import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { useState } from 'react';
import { expect, it, vi } from 'vitest';

import { answerDialog } from '@/tests/dialogs';
import { renderWithRouter } from '@/tests/render';
import { server } from '@/tests/server';

import { DeleteAction } from './DeleteAction';

function renderAction(onDeleted: () => void) {
  function Host() {
    const [isShown, setIsShown] = useState(true);
    return (
      <>
        <button onClick={() => setIsShown(false)}>Weg</button>
        {isShown ? (
          <DeleteAction
            label="Mieter löschen"
            question="Mieter „Erika“ löschen?"
            path="/mieters/3"
            onDeleted={onDeleted}
          />
        ) : null}
      </>
    );
  }
  renderWithRouter(<Host />);
  fireEvent.click(screen.getByRole('button', { name: 'Mieter löschen' }));
}

it('löscht nichts, wenn abgebrochen wird', async () => {
  const onDeleted = vi.fn();
  const hit = vi.fn();
  server.use(
    http.delete('/api/v1/mieters/3', () => {
      hit();
      return new HttpResponse(null, { status: 204 });
    }),
  );
  renderAction(onDeleted);
  await answerDialog('Mieter „Erika“ löschen?', 'Abbrechen');
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(hit).not.toHaveBeenCalled();
  expect(onDeleted).not.toHaveBeenCalled();
});

it('holt niemanden zurück, der die Seite während des Löschens verlassen hat', async () => {
  const onDeleted = vi.fn();
  let finish: () => void = () => {};
  const waiting = new Promise<void>((resolve) => (finish = resolve));
  server.use(
    http.delete('/api/v1/mieters/3', async () => {
      await waiting;
      return new HttpResponse(null, { status: 204 });
    }),
  );
  renderAction(onDeleted);
  await answerDialog('Mieter „Erika“ löschen?', 'Löschen');
  fireEvent.click(screen.getByText('Weg'));
  finish();
  // Antwort und Folgeschritte abwarten, sonst prüft der Test zu früh.
  await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
  expect(onDeleted).not.toHaveBeenCalled();
});
