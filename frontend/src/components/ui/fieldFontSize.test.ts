/**
 * iOS zoomt beim Antippen in jedes Feld unter 16 px. Am Handy brauchen Textfelder deshalb
 * `text-body` (oder größer). jsdom kennt kein Layout, geprüft werden die Klassen im Quelltext.
 */

import { expect, it } from 'vitest';

const sources = import.meta.glob<string>(['/src/**/*.tsx', '!/src/**/*.test.tsx'], {
  query: '?raw',
  import: 'default',
  eager: true,
});

const FIELD = /<(?:input|select|textarea)\n[\s\S]*?\n\s*\/?>/g;
const WITHOUT_KEYBOARD = /type="(?:checkbox|radio|file)"/;
const LARGE_ENOUGH = /(?<![\w:-])text-(?:body|headline)(?![\w-])/;

/** Klassen des Feldes; eine Konstante wird in allen Quelltexten nachgeschlagen. */
function classesOf(field: string): string {
  const name = /className=\{([A-Z_]+)\}/.exec(field)?.[1];
  if (!name) return field;
  const definition = new RegExp(`const ${name} =\\s*'([^']*)'`);
  return Object.values(sources)
    .map((source) => definition.exec(source)?.[1] ?? '')
    .join('');
}

it('Textfelder sind am Handy mindestens 16 px groß', () => {
  const fields = Object.entries(sources).flatMap(([file, source]) =>
    [...source.matchAll(FIELD)].map(([field]) => ({ file, field })),
  );
  const tooSmall = fields
    .filter(({ field }) => !WITHOUT_KEYBOARD.test(field) && !LARGE_ENOUGH.test(classesOf(field)))
    .map(({ file }) => file);
  expect(fields.length).toBeGreaterThan(10);
  expect(tooSmall).toEqual([]);
});
