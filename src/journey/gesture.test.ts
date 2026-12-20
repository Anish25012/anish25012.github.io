// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createWheelGesture, swipeDirection } from './gesture';

describe('createWheelGesture', () => {
  function burst(start = 0, middleGap = 16) {
    return Array.from({ length: 30 }, (_, i) => ({
      delta: 90 * 0.88 ** i,
      time: start + i * 16 + (i >= 15 ? middleGap - 16 : 0),
    }));
  }

  function moves(events: { delta: number; time: number }[]) {
    const wheel = createWheelGesture();
    return events.map(({ delta, time }) => wheel.feed(delta, time)).filter(move => move !== 0);
  }

  it('moves once through a decaying trackpad burst', () => {
    expect(moves(burst())).toEqual([1]);
  });

  it('ignores the inertia tail even across a 300 ms busy frame', () => {
    expect(moves(burst(0, 300))).toEqual([1]);
  });

  it('recognises two bursts separated by 700 ms', () => {
    const first = burst();
    const second = burst(first[first.length - 1].time + 700);
    expect(moves([...first, ...second])).toEqual([1, 1]);
  });

  it('accepts a weaker push after 700 ms even without a surge', () => {
    const wheel = createWheelGesture();
    expect(wheel.feed(90, 0)).toBe(1);
    expect(wheel.feed(45, 700)).toBe(1);
  });

  it('accepts a push that doubles the previous delta and reaches 24 px during inertia', () => {
    const wheel = createWheelGesture();
    expect([60, 30, 12, 24, 18].map((dy, i) => wheel.feed(dy, i * 16))).toEqual([1, 0, 0, 1, 0]);
  });

  it.each([
    { gap: 150, expected: [1] },
    { gap: 400, expected: [1, 1, 1, 1] },
  ])('groups mouse-wheel notches $gap ms apart', ({ gap, expected }) => {
    const notches = [0, 1, 2, 3].map(i => ({ time: i * gap, delta: 100 }));
    expect(moves(notches)).toEqual(expected);
  });

  it('accumulates small deltas up to the threshold and ignores the rest', () => {
    const wheel = createWheelGesture();
    expect([8, 8, 7, 1, 8].map((dy, i) => wheel.feed(dy, i * 16))).toEqual([0, 0, 0, 1, 0]);
  });

  it('starts a new gesture on a deliberate reversal without a pause', () => {
    const wheel = createWheelGesture();
    expect(wheel.feed(40, 0)).toBe(1);
    expect(wheel.feed(-30, 16)).toBe(-1);
    expect(wheel.feed(-20, 32)).toBe(0);
  });

  it('ignores NaN and zero without losing a partial gesture', () => {
    const wheel = createWheelGesture();
    expect(wheel.feed(12, 0)).toBe(0);
    expect(wheel.feed(NaN, 16)).toBe(0);
    expect(wheel.feed(0, 32)).toBe(0);
    expect(wheel.feed(16, 48)).toBe(1);
    expect(wheel.feed(0, 64)).toBe(0);
    expect(wheel.feed(24, 80)).toBe(0);
  });

  it('resets both the accumulated distance and the one-move limit', () => {
    const wheel = createWheelGesture();
    expect(wheel.feed(20, 0)).toBe(0);
    wheel.reset();
    expect(wheel.feed(10, 16)).toBe(0);
    expect(wheel.feed(30, 32)).toBe(1);
    wheel.reset();
    expect(wheel.feed(30, 48)).toBe(1);
  });
});

describe('swipeDirection', () => {
  it.each([
    { direction: 'up', dx: 10, dy: -80, ms: 250, move: 1 },
    { direction: 'down', dx: -10, dy: 48, ms: 900, move: -1 },
    { direction: 'mostly sideways', dx: 120, dy: -80, ms: 250, move: 0 },
    { direction: 'too short', dx: 0, dy: -47, ms: 250, move: 0 },
    { direction: 'too slow', dx: 0, dy: -80, ms: 901, move: 0 },
  ])('returns $move for a swipe that is $direction', ({ dx, dy, ms, move }) => {
    expect(swipeDirection(dx, dy, ms)).toBe(move);
  });
});
