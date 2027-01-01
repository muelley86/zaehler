import { createContext } from 'react';

/** Ziele in der Kopfzeile am Handy, in die `LargeTitle` Titel und Aktion zeichnet. */
export interface PageHeaderSlots {
  title: HTMLElement | null;
  action: HTMLElement | null;
}

/** `null` = kein Rahmen vorhanden (Anmeldung, einzelne Komponententests). */
export const PageHeaderContext = createContext<PageHeaderSlots | null>(null);
