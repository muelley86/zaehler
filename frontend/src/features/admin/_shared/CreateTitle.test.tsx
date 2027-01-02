import { useState } from 'react';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';

import { PageHeaderContext } from '@/components/shell/page-header-context';
import { renderWithRouter } from '@/tests/render';

import { CreateTitle } from './CreateTitle';

const form = (close: () => void) => (
  <>
    <input aria-label="Name" />
    <button onClick={close}>Fertig</button>
  </>
);

it('behält die Eingaben bei Escape und schließt nach dem Anlegen', async () => {
  const user = userEvent.setup();
  renderWithRouter(
    <CreateTitle title="Mieter" createLabel="Mieter anlegen">
      {form}
    </CreateTitle>,
  );
  await user.click(screen.getByRole('button', { name: 'Mieter anlegen' }));
  await user.type(screen.getByLabelText('Name'), 'Erika');
  await user.keyboard('{Escape}');
  expect(screen.getByLabelText('Name')).toHaveValue('Erika');

  await user.click(screen.getByRole('button', { name: 'Fertig' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
});

function PhoneFrame() {
  const [title, setTitle] = useState<HTMLElement | null>(null);
  const [action, setAction] = useState<HTMLElement | null>(null);
  return (
    <PageHeaderContext value={{ title, action }}>
      <header>
        <div ref={setTitle} />
        <div ref={setAction} />
      </header>
      <CreateTitle title="Mieter" createLabel="Mieter anlegen">
        {form}
      </CreateTitle>
    </PageHeaderContext>
  );
}

it('zeigt am Handy nur das Plus in der Kopfzeile', async () => {
  const user = userEvent.setup();
  renderWithRouter(<PhoneFrame />);
  const buttons = screen.getAllByRole('button', { name: 'Mieter anlegen' });
  expect(buttons).toHaveLength(1);
  expect(within(screen.getByRole('banner')).getByRole('button')).toBe(buttons[0]);
  await user.click(buttons[0]!);
  expect(screen.getByRole('dialog', { name: 'Mieter anlegen' })).toBeInTheDocument();
});
