import { describe, expect, it } from 'vitest';
import { strokesFromMask, strokeTimeline, type GlyphMask } from './strokes';
import type { BrushStroke } from './types';

function mask(inside: (x: number, y: number) => boolean, width = 80, height = 80): GlyphMask {
  const alpha = Uint8Array.from({ length: width * height }, (_, i) =>
    inside(i % width, Math.floor(i / width)) ? 255 : 0);
  return { width, height, alpha, glyphs: [{ x0: 0, y0: 0, x1: width, y1: height }] };
}

function trace(input: GlyphMask) {
  const strokes = strokesFromMask(input);
  const points = strokes.flatMap(s => s.points);
  expect(points.every(p => p.r >= 1)).toBe(true);
  let total = 0, covered = 0;
  for (let i = 0; i < input.alpha.length; i++) {
    if (!input.alpha[i]) continue;
    total++;
    const x = i % input.width, y = Math.floor(i / input.width);
    if (points.some(p => (p.x - x) ** 2 + (p.y - y) ** 2 <= (1.2 * p.r) ** 2)) covered++;
  }
  expect(covered / total).toBeGreaterThanOrEqual(0.99);
  return strokes;
}

function ends(stroke: BrushStroke) {
  return [stroke.points[0], stroke.points[stroke.points.length - 1]];
}

describe('strokesFromMask', () => {
  it('writes a horizontal bar from the left, even at a frame edge', () => {
    const strokes = trace(mask((x, y) => x < 70 && y < 10));
    expect(strokes).toHaveLength(1);
    const [start, end] = ends(strokes[0]);
    expect(start.x).toBeLessThan(8);
    expect(end.x).toBeGreaterThan(60);
    expect(strokes[0].points.every(p => Math.abs(p.y - 4.5) <= 1)).toBe(true);
    expect(strokes[0].points[5].r).toBe(5);
  });

  it('writes a vertical bar from the top', () => {
    const strokes = trace(mask((x, y) => x >= 21 && x < 30 && y >= 8 && y < 75));
    expect(strokes).toHaveLength(1);
    const [start, end] = ends(strokes[0]);
    expect(start.y).toBeLessThan(15);
    expect(end.y).toBeGreaterThan(65);
    expect(start.x).toBeCloseTo(25, 0);
  });

  it('takes an L in one continuous motion around the bend', () => {
    const strokes = trace(mask((x, y) => (x < 10 || y >= 70) && x < 60));
    expect(strokes).toHaveLength(1);
    const [start, end] = ends(strokes[0]);
    expect(start.y).toBeLessThan(10);
    expect(end.x).toBeGreaterThan(50);
    expect(strokes[0].length).toBeGreaterThan(110);
  });

  it('joins the crossbar of a T and paints it before the stem', () => {
    const strokes = trace(mask((x, y) => y < 10 || (x >= 35 && x < 45)));
    expect(strokes).toHaveLength(2);
    const [a, b] = ends(strokes[0]);
    const [c, d] = ends(strokes[1]);
    expect(a.x).toBeLessThan(10);
    expect(b.x).toBeGreaterThan(70);
    expect(c.y).toBeLessThan(10);
    expect(d.y).toBeGreaterThan(70);
  });

  it('pairs both sets of opposite arms at a crossing', () => {
    const strokes = trace(mask((x, y) => Math.abs(x - 40) <= 4 || Math.abs(y - 40) <= 4));
    expect(strokes).toHaveLength(2);
    expect(ends(strokes[0])[0].y).toBeLessThan(8);
    expect(ends(strokes[1])[0].x).toBeLessThan(8);
  });

  it('covers a short spur without adding a pen lift', () => {
    const strokes = trace(mask((x, y) => Math.abs(y - 15) <= 4 ||
      (Math.abs(x - 36) <= 2 && y >= 6 && y < 15)));
    expect(strokes).toHaveLength(1);
    expect(ends(strokes[0])[0].x).toBeLessThan(8);
  });

  it('starts a ring at the top and travels anticlockwise in canvas coordinates', () => {
    const strokes = trace(mask((x, y) => Math.abs(Math.hypot(x - 40, y - 40) - 26) <= 5));
    expect(strokes).toHaveLength(1);
    const { points } = strokes[0];
    expect(points[0]).toEqual(points.at(-1));
    expect(points[0].y).toBe(Math.min(...points.map(p => p.y)));
    expect(points[0].y).toBeLessThan(17);
    expect(points[Math.floor(points.length / 4)].x).toBeLessThan(20);
  });

  it('uses glyph order first, then height bands and left-to-right order', () => {
    const input = mask((x, y) => (x < 8 && y < 35) ||
      (x >= 44 && x < 52 && y >= 14 && y < 45) || (x >= 66 && x < 74 && y >= 5 && y < 45));
    input.glyphs = [
      { x0: 40, y0: 0, x1: 80, y1: 80 },
      { x0: 0, y0: 0, x1: 40, y1: 80 },
    ];
    const strokes = trace(input);
    expect(strokes.map(s => s.glyph)).toEqual([0, 0, 1]);
    expect(strokes[0].points[0].x).toBeLessThan(strokes[1].points[0].x);
  });

  it('ignores empty masks, truncated data and islands below twelve pixels', () => {
    expect(strokesFromMask(mask(() => false))).toEqual([]);
    expect(strokesFromMask(mask((x, y) => x < 11 && y === 0))).toEqual([]);
    expect(strokesFromMask({ ...mask(() => true), alpha: [] })).toEqual([]);
    expect(strokesFromMask(mask(() => true, 0, 0))).toEqual([]);
    expect(trace(mask((x, y) => x < 4 && y < 3))).toHaveLength(1);
  });

  it('reads interleaved alpha, honours the threshold and leaves the mask alone', () => {
    const input = mask((x, y) => x >= 8 && y < 6);
    const alpha = Uint8ClampedArray.from({ length: input.alpha.length * 4 }, (_, i) =>
      i % 4 === 3 ? input.alpha[i >>> 2] / 3 : 255);
    const rgba = { ...input, alpha, stride: 4, offset: 3 };
    const copy = alpha.slice();
    expect(strokesFromMask(rgba)).toEqual([]);
    expect(strokesFromMask(rgba, { threshold: 85 })).toEqual(trace(input));
    expect(alpha.every((v, i) => v === copy[i])).toBe(true);
  });
});

describe('strokeTimeline', () => {
  const strokes = [10, 40, 20].map((length, i) => ({ length, glyph: i < 2 ? 0 : 1, points: [] }));

  it('weights by length, leaves room for lifts and glyph changes, and ends at one', () => {
    const times = strokeTimeline(strokes);
    const durations = times.map(t => t.end - t.start);
    expect(durations[1] / durations[0]).toBeCloseTo(4 ** 0.85);
    times.forEach((t, i) => {
      const gap = t.start - (times[i - 1]?.end ?? 0);
      expect(gap).toBeCloseTo(durations[i] * 0.18 + (i === 2 ? 0.012 : 0), 8);
      expect(t.end).toBeGreaterThan(t.start);
    });
    expect(times.at(-1)?.end).toBe(1);
  });

  it('handles empty names, single dots and optional pauses', () => {
    expect(strokeTimeline([])).toEqual([]);
    expect(strokeTimeline([{ ...strokes[0], length: 0 }], { lift: 0 })).toEqual([{ start: 0, end: 1 }]);
    const times = strokeTimeline(strokes, { lift: 0, glyphPause: 0.1 });
    expect(times[1].start).toBe(times[0].end);
    expect(times[2].start - times[1].end).toBeCloseTo(0.1);
  });
});
