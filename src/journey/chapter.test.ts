import { describe, expect, it } from 'vitest';
import { japaneseNumeral, setChapter } from './chapter';

describe('japaneseNumeral', () => {
  it.each([
    [1, '一'],
    [4, '四'],
    [10, '十'],
    [11, '十一'],
    [20, '二十'],
    [21, '二十一'],
    [99, '九十九'],
  ] as const)('writes %i as %s', (number, expected) => {
    expect(japaneseNumeral(number)).toBe(expected);
  });

  it.each([0, 100, 1.5, NaN, Infinity])('rejects %s', (number) => {
    expect(() => japaneseNumeral(number)).toThrow(RangeError);
  });
});

describe('setChapter', () => {
  it('writes both progress values and clamps each end of the range', () => {
    const el = document.createElement('header');
    for (const [entrance, exit, expectedIn, expectedOut] of [
      [0.35, 0.6, '0.35', '0.6'],
      [2, -1, '1', '0'],
      [-1, 2, '0', '1'],
      [NaN, Infinity, '0', '1'],
    ] as const) {
      setChapter(el, { in: entrance, out: exit });
      expect(el.style.getPropertyValue('--chapter-in')).toBe(expectedIn);
      expect(el.style.getPropertyValue('--chapter-out')).toBe(expectedOut);
    }
  });

  it('toggles data-shown at the entrance and exit thresholds in either direction', () => {
    const el = document.createElement('header');
    setChapter(el, { in: 0.01, out: 0 });
    expect(el.hasAttribute('data-shown')).toBe(false);
    setChapter(el, { in: 0.02, out: 0 });
    expect(el.hasAttribute('data-shown')).toBe(true);
    setChapter(el, { in: 1, out: 0.99 });
    expect(el.hasAttribute('data-shown')).toBe(false);
    setChapter(el, { in: 1, out: 0.98 });
    expect(el.hasAttribute('data-shown')).toBe(true);
    setChapter(el, { in: 0, out: 0 });
    expect(el.hasAttribute('data-shown')).toBe(false);
  });
});
