/** Startbildschirm und App-Symbole: Farben, freie Ausrichtung, Maße der Bilder. */

import { describe, expect, it } from 'vitest';

import html from '../../index.html?raw';
import manifestRaw from '../../public/manifest.webmanifest?raw';
import appleIcon from '../../public/icons/apple-touch-icon.png?inline';
import icon192 from '../../public/icons/icon-192.png?inline';
import icon512 from '../../public/icons/icon-512.png?inline';

const manifest: unknown = JSON.parse(manifestRaw);

/** Breite und Höhe stehen im PNG-Kopf ab Byte 16. */
function pngSize(dataUrl: string): [number, number] {
  const bytes = Uint8Array.from(atob(dataUrl.split(',')[1] ?? ''), (c) => c.charCodeAt(0));
  const view = new DataView(bytes.buffer);
  return [view.getUint32(16), view.getUint32(20)];
}

describe('Installierte App', () => {
  it('startet tannengrün und in jeder Ausrichtung', () => {
    expect(manifest).toMatchObject({ theme_color: '#14382b', background_color: '#14382b' });
    expect(manifest).not.toHaveProperty('orientation');
  });

  it('färbt die Statusleiste wie die Kopfzeile', () => {
    expect(html).toContain('media="(prefers-color-scheme: light)" content="#14382b"');
    expect(html).toContain('media="(prefers-color-scheme: dark)" content="#0a2319"');
  });

  it('bringt Symbole in den angegebenen Maßen mit', () => {
    expect(html).toContain('<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />');
    expect(pngSize(icon192)).toEqual([192, 192]);
    expect(pngSize(icon512)).toEqual([512, 512]);
    expect(pngSize(appleIcon)).toEqual([180, 180]);
  });
});
