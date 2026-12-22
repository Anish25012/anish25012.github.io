import { describe, expect, it } from 'vitest';
import { RENDER_SCALES, RenderScaler } from './renderscale';

/** Feeds frames of `ms` for `forMs`, returning the first suggestion and the time it came. */
function run(scaler: RenderScaler, ms: number, forMs: number, from = 0): { suggestion: number | null; now: number } {
  let now = from;
  while (now < from + forMs) {
    now += ms;
    const suggestion = scaler.sample(ms, now);
    if (suggestion !== null) return { suggestion, now };
  }
  return { suggestion: null, now };
}

/** A machine whose frame costs a fixed part plus a part per pixel, capped by a 60 Hz screen. */
const machine = (fixed: number, perPixel: number) => (scale: number) => Math.max(1000 / 60, fixed + perPixel * scale * scale);

describe('RenderScaler', () => {
  it('never changes anything on a machine that holds 60 frames a second', () => {
    const scaler = new RenderScaler();
    expect(run(scaler, 1000 / 60, 60_000).suggestion).toBeNull();
    expect(scaler.scale).toBe(1);
  });

  it('never changes anything on a fast screen running faster than 60', () => {
    const scaler = new RenderScaler();
    expect(run(scaler, 1000 / 144, 30_000).suggestion).toBeNull();
  });

  it('settles on a scale that holds the target, in a few moves, and stays there', () => {
    // The laptop's built-in graphics: 26 ms a frame at full size, 15 ms at 0.65.
    const cost = machine(7.4, 18.9);
    const scaler = new RenderScaler();
    let now = 0;
    let moves = 0;
    for (;;) {
      const step = run(scaler, cost(scaler.scale), 20_000, now);
      now = step.now;
      if (step.suggestion === null) break;
      expect(step.suggestion).toBeLessThan(scaler.scale);
      scaler.applied(step.suggestion, now);
      moves++;
    }
    expect(moves).toBeLessThanOrEqual(3);
    expect(cost(scaler.scale)).toBeLessThanOrEqual(1000 / 60 * 1.12);
    expect(scaler.scale).toBeGreaterThanOrEqual(0.6);
    // And it does not climb back to a size that was too slow.
    expect(run(scaler, cost(scaler.scale), 60_000, now).suggestion).toBeNull();
  });

  it('goes straight down several steps when the frame rate is far off', () => {
    const scaler = new RenderScaler();
    const { suggestion } = run(scaler, 60, 5000);
    expect(suggestion).toBe(RENDER_SCALES.at(-1));
  });

  it('does not go below the comfortable scale for a frame rate that is already acceptable', () => {
    // 48 frames a second at 0.6 (a 144 Hz screen showing every third refresh).
    const scaler = new RenderScaler();
    scaler.start(0.6);
    expect(run(scaler, 20.8, 30_000).suggestion).toBeNull();
    // Under 45 it does.
    expect(run(scaler, 26, 5000, 30_000).suggestion).toBe(0.5);
  });

  it('forgets the comparison when the place changes before the next measurement', () => {
    const scaler = new RenderScaler();
    const down = run(scaler, 24, 5000);
    scaler.applied(down.suggestion!, down.now);
    scaler.reset(down.now + 100); // a flight
    // No better here, but it is another place: it must not jump back up.
    const next = run(scaler, 24, 5000, down.now + 100);
    expect(next.suggestion === null || next.suggestion < down.suggestion!).toBe(true);
  });

  it('stops at the smallest scale', () => {
    const scaler = new RenderScaler();
    scaler.start(0.5);
    expect(run(scaler, 40, 20_000).suggestion).toBeNull();
    expect(scaler.scale).toBe(0.5);
  });

  it('ignores hitches and the frames right after a change', () => {
    const scaler = new RenderScaler();
    scaler.reset(0);
    let now = 0;
    for (let i = 0; i < 20; i++) { now += 15; expect(scaler.sample(300, now)).toBeNull(); }
    expect(run(scaler, 1000 / 60, 5000, now).suggestion).toBeNull();
  });

  it('tries one step larger after a long calm spell from a remembered scale, once', () => {
    const scaler = new RenderScaler({ calmMs: 5000 });
    scaler.start(0.6);
    const up = run(scaler, 1000 / 60, 30_000);
    expect(up.suggestion).toBe(0.72);
    scaler.applied(0.72, up.now);
    // Too slow there: back down, and it is not tried again.
    const down = run(scaler, 24, 10_000, up.now);
    expect(down.suggestion).toBe(0.6);
    scaler.applied(0.6, down.now);
    expect(run(scaler, 1000 / 60, 60_000, down.now).suggestion).toBeNull();
    // Until the picture changes size.
    scaler.resized(down.now + 60_000);
    expect(run(scaler, 1000 / 60, 30_000, down.now + 60_000).suggestion).toBe(0.72);
  });

  it('goes back when a smaller picture does not help, and stays', () => {
    // A slow processor: 30 ms a frame whatever the size.
    const scaler = new RenderScaler();
    const down = run(scaler, 30, 5000);
    expect(down.suggestion).toBeLessThan(1);
    scaler.applied(down.suggestion!, down.now);
    const back = run(scaler, 29.5, 5000, down.now);
    expect(back.suggestion).toBe(1);
    scaler.applied(1, back.now);
    expect(run(scaler, 30, 60_000, back.now).suggestion).toBeNull();
    expect(scaler.scale).toBe(1);
  });

  it('starts from the nearest step at or below a remembered scale', () => {
    const scaler = new RenderScaler();
    scaler.start(0.8);
    expect(scaler.scale).toBe(0.72);
    scaler.start(0.1);
    expect(scaler.scale).toBe(0.5);
    scaler.start(1);
    expect(scaler.scale).toBe(1);
  });
});
