import { describe, expect, it } from 'vitest';
import { SMOOTH_MAX, SMOOTH_RUN, whenSmooth } from './smoothly';

/** Runs whenSmooth over a fixed list of frame times; returns the time it called ready. */
function runAt(times: number[]): number | null {
  let i = 0;
  let clock = 0;
  let fired: number | null = null;
  let queued: (() => void) | null = null;
  whenSmooth((fn) => { queued = fn; return ++i; }, () => {}, () => { fired = clock; }, () => clock);
  for (const t of times) {
    if (fired !== null || !queued) break;
    clock = t;
    const fn: () => void = queued;
    queued = null;
    fn();
  }
  return fired;
}

describe('whenSmooth', () => {
  it('starts after SMOOTH_RUN smooth frames in a row', () => {
    const frames = Array.from({ length: SMOOTH_RUN + 3 }, (_, k) => (k + 1) * 16);
    expect(runAt(frames)).toBe(frames[SMOOTH_RUN]);
  });

  it('waits out a stall before counting again', () => {
    // 16, then a 400 ms stall, then smooth frames: counting restarts after it.
    const after = Array.from({ length: SMOOTH_RUN + 3 }, (_, k) => 416 + k * 16);
    expect(runAt([16, ...after])).toBe(after[SMOOTH_RUN]);
  });

  it('gives up waiting after the maximum', () => {
    const slow = Array.from({ length: 20 }, (_, k) => (k + 1) * 100);
    expect(runAt(slow)).toBe(SMOOTH_MAX);
  });
});
