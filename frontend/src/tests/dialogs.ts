/** Rückfragen der App im Test beantworten (`DialogHost` muss gerendert sein). */

import { fireEvent, screen, within } from '@testing-library/react';

/** Wartet auf die Rückfrage mit diesem Titel und klickt darin auf den Knopf. */
export async function answerDialog(title: string | RegExp, button: string) {
  const dialog = await screen.findByRole('dialog', { name: title });
  fireEvent.click(within(dialog).getByRole('button', { name: button }));
}
