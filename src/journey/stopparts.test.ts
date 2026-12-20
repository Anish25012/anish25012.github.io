// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { setArrive } from './stopparts';

it.each([
  [-1, '0'],
  [0, '0'],
  [0.42, '0.42'],
  [1, '1'],
  [2, '1'],
  [NaN, '0'],
])('writes %s as --arrive: %s', (amount, expected) => {
  const el = document.createElement('div');
  setArrive(el, amount);
  expect(el.style.getPropertyValue('--arrive')).toBe(expected);
});
