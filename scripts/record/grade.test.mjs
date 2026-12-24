// node --test scripts/record/grade.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GRADE, grader } from './grade.mjs';

const g = grader(GRADE);
const lightness = ([r, gg, b]) => 0.2126 * r + 0.7152 * gg + 0.0722 * b;
const spread = ([r, gg, b]) => Math.max(r, gg, b) - Math.min(r, gg, b);

test('black stays black and white stays white', () => {
  for (const v of g(0, 0, 0)) assert.ok(v < 0.002);
  for (const v of g(1, 1, 1)) assert.ok(v > 0.998);
});

test('grey stays grey, and never gets lighter', () => {
  let before = -1;
  for (let i = 0; i <= 20; i++) {
    const out = g(i / 20, i / 20, i / 20);
    assert.ok(spread(out) < 0.004, `grey ${i / 20} picked up colour`);
    assert.ok(out[0] <= i / 20 + 0.002, `grey ${i / 20} got lighter`);
    assert.ok(out[0] > before - 1e-9, 'a lighter grey must not come out darker than a darker one');
    before = out[0];
  }
});

test('pale blossom gets stronger and a little deeper, and keeps its hue', () => {
  const pale = [0.86, 0.74, 0.8]; const out = g(...pale);
  assert.ok(spread(out) > spread(pale) * 1.15, 'not stronger');
  assert.ok(lightness(out) < lightness(pale), 'not deeper');
  assert.ok(out[0] > out[2] && out[2] > out[1], 'no longer pink');
});

test('colour that is already strong is not pushed further', () => {
  for (const strong of [[1, 0.62, 0.2], [0.85, 0.65, 0.15], [0.9, 0.2, 0.35]]) {
    const out = g(...strong);
    assert.ok(spread(out) <= spread(strong) + 0.02, `${strong} got stronger`);
  }
});

test('the brightest light is left alone: sky, lanterns and water do not blow out', () => {
  for (const bright of [[1, 0.97, 0.9], [0.98, 0.95, 0.93], [0.96, 0.94, 0.97]]) {
    const out = g(...bright);
    // (Strengthening a pale colour moves its channels apart a little; what must not happen is more light.)
    assert.ok(lightness(out) <= lightness(bright) + 0.002, `${bright} got brighter`);
    for (let i = 0; i < 3; i++) assert.ok(out[i] <= bright[i] + 0.02 && out[i] <= 1, `${bright} is pushed towards white`);
    assert.ok(lightness(bright) - lightness(out) < 0.03, `${bright} lost its light`);
  }
});

test('every colour comes out as a colour the screen can show', () => {
  for (let r = 0; r <= 8; r++) for (let gg = 0; gg <= 8; gg++) for (let b = 0; b <= 8; b++) {
    for (const v of g(r / 8, gg / 8, b / 8)) assert.ok(Number.isFinite(v) && v >= 0 && v <= 1);
  }
});
