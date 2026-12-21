import { describe, expect, it } from 'vitest';
import { cubicBezier, FULL, QUICK, REVEAL_EASE, REVEAL_EASE_CSS } from './timing';

describe('cubicBezier', () => {
  const reveal = cubicBezier(...REVEAL_EASE);

  it('returns the endpoints and clamps times outside the curve', () => {
    expect(reveal(-0.5)).toBe(0);
    expect(reveal(0)).toBe(0);
    expect(reveal(1)).toBe(1);
    expect(reveal(1.5)).toBe(1);
  });

  it('is linear when both control points lie on the diagonal', () => {
    const linear = cubicBezier(0, 0, 1, 1);
    for (let i = 0; i <= 100; i++) {
      const t = i / 100;
      expect(Math.abs(linear(t) - t)).toBeLessThan(1e-6);
    }
  });

  it('uses elapsed time as the x coordinate of the curve', () => {
    // Halfway along the parameter, x = (1/2)^3 and y = 1 - (1/2)^3.
    const ease = cubicBezier(0, 1, 0, 1);
    expect(ease(0.125)).toBeCloseTo(0.875, 6);
  });

  it('keeps the reveal symmetric and moves forward throughout', () => {
    let previous = reveal(0);
    for (let i = 1; i <= 200; i++) {
      const t = i / 200;
      const value = reveal(t);
      expect(value).toBeGreaterThanOrEqual(previous);
      expect(Math.abs(value + reveal(1 - t) - 1)).toBeLessThan(1e-4);
      previous = value;
    }
  });

  it('uses the same reveal control points in CSS and on the canvas', () => {
    expect(REVEAL_EASE_CSS.replace(/\s/g, '')).toBe(`cubic-bezier(${REVEAL_EASE.join(',')})`);
  });
});

describe('ink timelines', () => {
  it('finishes the full sweep before the name and dries the ink before the reveal', () => {
    const [start, end] = FULL.name;
    expect(end - start).toBeGreaterThanOrEqual(1500);
    expect(end - start).toBeLessThanOrEqual(2000);
    expect(FULL.sweep[1]).toBeLessThan(end);
    expect(FULL.dry[0]).toBeGreaterThanOrEqual(start);
    expect(FULL.dry[1]).toBeLessThanOrEqual(FULL.reveal[0]);
    expect(FULL.reveal[1]).toBeLessThan(4500);
    expect(FULL.tagline).toBeLessThanOrEqual(4500);
  });

  it('starts the quick reveal once drying has begun and finishes before 1.5 seconds', () => {
    expect(QUICK.reveal[0]).toBeGreaterThanOrEqual(QUICK.dry[0]);
    expect(QUICK.reveal[1]).toBeLessThan(1500);
  });
});
