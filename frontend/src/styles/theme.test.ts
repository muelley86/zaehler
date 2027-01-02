/**
 * Prüft die Farbwerte aus `index.css` gegen die Designregel „Text mindestens 4,5:1“,
 * hell und dunkel. Liest die Datei direkt: jsdom löst CSS-Variablen nicht auf.
 */

import { describe, expect, it } from 'vitest';

import css from './index.css?raw';

const MIN_CONTRAST = 4.5;
const TEXT = ['label', 'secondary', 'tertiary', 'primary-deep', 'success', 'warning', 'danger'];
const GROUNDS = ['bg', 'bg-wash', 'surface-solid', 'fill', 'fill-strong', 'primary-soft'];
/** Medienfarben stehen nie auf `fill-strong`. */
const MEDIA = ['electricity', 'water', 'oil', 'gas'];
const WHITE_ON = ['primary-fill', 'success-fill', 'warning-fill', 'danger-fill'];

type Theme = 'light' | 'dark';
type Rgb = [number, number, number];

function readTokens(theme: Theme): Map<string, string> {
  const block = theme === 'light' ? /:root,\s*\.light\s*\{([^}]*)\}/ : /\n\.dark\s*\{([^}]*)\}/;
  const tokens = new Map<string, string>();
  for (const [, name, value] of (block.exec(css)?.[1] ?? '').matchAll(
    /--([\w-]+):\s*(#[0-9a-f]{6});/g,
  )) {
    if (name && value) tokens.set(name, value);
  }
  return tokens;
}

function rgb(hex: string): Rgb {
  const channel = (at: number) => parseInt(hex.slice(at, at + 2), 16) / 255;
  return [channel(1), channel(3), channel(5)];
}

function luminance(color: Rgb): number {
  const [r, g, b] = color.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
}

function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
}

function tint(color: Rgb, ground: Rgb, share: number): Rgb {
  const mix = (i: 0 | 1 | 2) => color[i] * share + ground[i] * (1 - share);
  return [mix(0), mix(1), mix(2)];
}

function pairs(a: string[], b: string[]): [string, string][] {
  return a.flatMap((x) => b.map((y): [string, string] => [x, y]));
}

describe.each<Theme>(['light', 'dark'])('Farben %s', (theme) => {
  const tokens = readTokens(theme);
  const color = (name: string): Rgb => {
    const hex = tokens.get(name);
    if (!hex) throw new Error(`Token --${name} fehlt (${theme}) oder ist kein Hex-Wert`);
    return rgb(hex);
  };

  it.each([...pairs(TEXT, GROUNDS), ...pairs(MEDIA, GROUNDS.slice(0, 4))])(
    '%s ist auf %s lesbar',
    (fg, bg) => {
      expect(contrast(color(fg), color(bg))).toBeGreaterThanOrEqual(MIN_CONTRAST);
    },
  );

  it.each(pairs([...MEDIA, 'success', 'warning', 'danger'], ['bg', 'surface-solid']))(
    '%s ist auf 15 %% der eigenen Tönung über %s lesbar',
    (fg, bg) => {
      const ground = tint(color(fg), color(bg), 0.15);
      expect(contrast(color(fg), ground)).toBeGreaterThanOrEqual(MIN_CONTRAST);
    },
  );

  it.each([0, 0.5, 1])('Monatswert ist auf %s Tönung der Monatstabelle lesbar', (share) => {
    const ground = tint(color('primary-soft'), color('bg'), share);
    expect(contrast(color('label'), ground)).toBeGreaterThanOrEqual(MIN_CONTRAST);
  });

  it.each(WHITE_ON)('weiße Schrift ist auf %s lesbar', (bg) => {
    expect(contrast([1, 1, 1], color(bg))).toBeGreaterThanOrEqual(MIN_CONTRAST);
  });

  it.each([
    ['on-action', 'action'],
    ['on-brand', 'brand'],
    ['brand-muted', 'brand'],
  ])('%s ist auf %s lesbar', (fg, bg) => {
    expect(contrast(color(fg), color(bg))).toBeGreaterThanOrEqual(MIN_CONTRAST);
  });
});

describe('Fokusrahmen', () => {
  it('fehlt nur bei Überschriften, die allein ein Skript fokussiert', () => {
    expect(css).toMatch(
      /:is\(h1, h2, h3\)\[tabindex='-1'\]:focus-visible \{\s*outline: none;\s*\}/,
    );
    expect(css).toMatch(/\*:focus-visible \{\s*outline: 2px solid var\(--primary\);/);
  });
});

describe('Altlasten des früheren Aussehens', () => {
  const sources = Object.entries(
    import.meta.glob<string>('../**/*.{tsx,css}', {
      query: '?raw',
      import: 'default',
      eager: true,
    }),
  ).filter(([file]) => !file.includes('.test.'));
  /** Kamera- und Fotoansicht liegen immer auf Schwarz, der Rechnungsanhang ist ein Druckbogen. */
  const ALLOWED: Record<string, string[]> = {
    'backdrop-blur': ['QrScanSheet.tsx', 'PhotoLightbox.tsx'],
    'shadow-card': ['BillingAttachmentPage.tsx'],
  };

  it.each([
    ['PageGlows', /PageGlows/],
    ['shadow-glow', /shadow-glow/],
    ['glass', /(?<![\w-])(md:)?glass(?![\w-])/],
    ['shadow-glass', /shadow-glass/],
    ['shadow-card', /shadow-card/],
    ['backdrop-blur', /backdrop-blur/],
    ['bg-gradient', /bg-gradient-(primary|brand)/],
    ['bg-type', /bg-type-/],
    ['uppercase', /(?<![\w-])uppercase(?![\w-])/],
  ])('kein „%s“ mehr im Code', (name, pattern) => {
    expect(sources.length).toBeGreaterThan(50);
    const hits = sources
      .filter(([file, code]) => {
        const allowed = ALLOWED[name]?.some((end) => file.endsWith(end)) ?? false;
        return !allowed && pattern.test(code);
      })
      .map(([file]) => file);
    expect(hits).toEqual([]);
  });
});
