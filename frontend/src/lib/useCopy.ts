import { useCallback, useEffect, useRef, useState } from 'react';

export type CopyState = 'idle' | 'copied' | 'failed';

const COPIED_MS = 2000;

/**
 * Kopieren ohne `navigator.clipboard`: Das gibt es nur über HTTPS und localhost, im
 * Heimnetz läuft die App aber oft über `http://`. Das Hilfsfeld hängt neben dem Knopf,
 * damit die Fokusfalle eines offenen Dialogs es nicht verdrängt.
 */
function copyWithSelection(text: string): boolean {
  const opener = document.activeElement;
  const field = document.createElement('textarea');
  field.value = text;
  field.readOnly = true;
  field.style.position = 'fixed';
  field.style.opacity = '0';
  (opener?.parentElement ?? document.body).appendChild(field);
  field.focus({ preventScroll: true });
  field.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    field.remove();
    if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
  }
}

async function copyText(text: string): Promise<boolean> {
  // Außerhalb von HTTPS fehlt das Objekt, auch wenn die Typen es immer vorsehen.
  const clipboard = navigator.clipboard as Clipboard | undefined;
  if (!clipboard) return copyWithSelection(text);
  try {
    await clipboard.writeText(text);
    return true;
  } catch {
    return copyWithSelection(text);
  }
}

/** In die Zwischenablage kopieren und sagen, ob es geklappt hat. */
export function useCopy(): { state: CopyState; copy: (text: string) => Promise<void> } {
  const [state, setState] = useState<CopyState>('idle');
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const copy = useCallback(async (text: string) => {
    window.clearTimeout(timer.current);
    const copied = await copyText(text);
    setState(copied ? 'copied' : 'failed');
    if (copied) timer.current = window.setTimeout(() => setState('idle'), COPIED_MS);
  }, []);

  return { state, copy };
}
