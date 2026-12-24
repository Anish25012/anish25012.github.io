import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';

// The paintings hold still until you have reached their stop: stops.css switches their
// animations off by naming the moving parts (naming "everything inside" restyled thousands
// of shapes at each arrival). A moving part that is not in that list would run early.

const root = join(__dirname, '..');
const dir = join(root, 'components', 'paintings');

/** Each rule of a stylesheet as [selector, declarations], comments and at-rule wrappers aside. */
function rules(css: string): [string, string][] {
  const out: [string, string][] = [];
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of plain.matchAll(/([^{}]+)\{([^{}]*)\}/g)) out.push([m[1].trim(), m[2]]);
  return out;
}

/** Splits at any of `marks` that is not inside brackets. */
function split(text: string, marks: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let part = '';
  for (const ch of text) {
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth--;
    if (!depth && marks.includes(ch)) { if (part.trim()) out.push(part.trim()); part = ''; } else part += ch;
  }
  if (part.trim()) out.push(part.trim());
  return out;
}

test('every animated part of a painting is one that stops.css holds still before you arrive', () => {
  const stops = readFileSync(join(root, 'styles', 'stops.css'), 'utf8');
  const held = /\[data-stop\]:not\(\[data-here\]\) :is\(([^)]+)\)\s*\{\s*animation: none !important;/.exec(stops);
  expect(held, 'the hold-still rule in stops.css').not.toBeNull();
  const names = held![1].split(',').map((s) => s.trim());
  expect(names.every((n) => /^\.[\w-]+$/.test(n)), 'the rule names classes only').toBe(true);

  const sources = readdirSync(dir).filter((f) => /\.(css|astro)$/.test(f)).map((f) => readFileSync(join(dir, f), 'utf8'));
  let animated = 0;
  for (const css of sources) {
    for (const [selector, body] of rules(css)) {
      if (!/(^|[;\s])animation(-name)?\s*:/.test(body)) continue;
      // (Keyframes' own steps and custom properties are not rules that start an animation.)
      if (/^(from|to|[\d.]+%)/.test(selector)) continue;
      animated++;
      // The part that moves is the last thing each selector names.
      for (const one of split(selector, ',')) {
        const last = split(one.trim(), ' >+~').pop()!;
        expect(names.some((n) => last.includes(n)), `"${one.trim()}" animates a part that stops.css does not hold still`).toBe(true);
      }
    }
  }
  expect(animated).toBeGreaterThan(3);
});

// A page of a book that is made ready ahead of a turn has its painting's moving parts in
// place, and book.css holds them still until the page has landed. That rule names the
// parts too (naming "everything inside" restyled the whole page as it landed).
test('every part of a painting that a page made ready sets going is one that book.css holds until it lands', () => {
  const book = readFileSync(join(root, 'journey', 'book.css'), 'utf8');
  const held = /\.book__spread\[data-primed\] :is\(([^)]+)\)\s*\{\s*animation-play-state: paused !important;/.exec(book);
  expect(held, 'the hold-until-landed rule in book.css').not.toBeNull();
  const names = held![1].split(',').map((s) => s.trim());
  expect(names.every((n) => /^\.[\w-]+$/.test(n)), 'the rule names classes only').toBe(true);

  const sources = readdirSync(dir).filter((f) => /\.(css|astro)$/.test(f)).map((f) => readFileSync(join(dir, f), 'utf8'));
  let primed = 0;
  for (const css of sources) {
    for (const [selector, body] of rules(css)) {
      if (!selector.includes('[data-primed]') || !/(^|[;\s])animation(-name)?\s*:/.test(body)) continue;
      primed++;
      for (const one of split(selector, ',')) {
        const last = split(one.trim(), ' >+~').pop()!;
        // (A list of parts, `:is(a b, c d)`: each one's own last name.)
        const parts = /^:is\((.*)\)$/.exec(last)?.[1];
        for (const part of parts ? split(parts, ',').map((p) => split(p, ' >+~').pop()!) : [last]) {
          expect(names.some((n) => part.includes(n)), `"${part}" is set going on a page made ready, and book.css does not hold it`).toBe(true);
        }
      }
    }
  }
  expect(primed).toBe(3);
});

// A state set on a whole page (a book's spread) must not be followed by "everything
// inside": the browser then restyles each of the page's thousands of shapes when the state
// changes, which is at the start of a turn or as the page lands.
test('no rule for a page\'s passing state ends in "everything inside"', () => {
  const files = [join(root, 'journey', 'book.css'), join(root, 'styles', 'stops.css'),
    ...readdirSync(dir).filter((f) => f.endsWith('.css')).map((f) => join(dir, f))];
  const states = /\[data-(nearby|primed|arriving|departing|active)\b/;
  for (const file of files) {
    for (const [selector] of rules(readFileSync(file, 'utf8'))) {
      for (const one of split(selector, ',')) {
        if (!states.test(one)) continue;
        const last = split(one.trim(), ' >+~').pop()!;
        expect(/^\*|^:is\(\*|^:where\(\*|^:not\(/.test(last), `"${one.trim()}" in ${file.split(/[\\/]/).pop()}`).toBe(false);
      }
    }
  }
});

// A `:has()` rule on a book or on the body makes the browser look through everything
// inside after each change there: 6 to 13 ms at the start of every page turn and again as
// the page landed. The states are said with attributes instead (book.ts).
test('no rule looks inside a book or the whole page with :has()', () => {
  for (const file of [join(root, 'journey', 'book.css'), join(root, 'styles', 'stage.css'), join(root, 'styles', 'stops.css')]) {
    for (const [selector] of rules(readFileSync(file, 'utf8'))) {
      expect(selector.includes(':has('), `"${selector}" in ${file.split(/[\\/]/).pop()}`).toBe(false);
    }
  }
});
