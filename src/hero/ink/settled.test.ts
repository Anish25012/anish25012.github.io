// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { inkSettled } from './settled';

const html = document.documentElement;
/** Has the promise resolved, once the pending microtasks and observers have run? */
async function settled(promise: Promise<void>): Promise<boolean> {
  let done = false;
  void promise.then(() => { done = true; });
  await vi.advanceTimersByTimeAsync(0);
  return done;
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); delete html.dataset.ink; });

describe('inkSettled', () => {
  it('resolves at once when there is no show, or it is over', async () => {
    expect(await settled(inkSettled())).toBe(true);
    html.dataset.ink = 'done';
    expect(await settled(inkSettled())).toBe(true);
    html.dataset.ink = 'fade';
    expect(await settled(inkSettled())).toBe(true);
  });

  it('waits through the show, before it starts and while it plays', async () => {
    html.dataset.ink = 'full';
    const wait = inkSettled();
    expect(await settled(wait)).toBe(false);
    html.dataset.ink = 'playing';
    expect(await settled(wait)).toBe(false);
    html.dataset.ink = 'done';
    expect(await settled(wait)).toBe(true);
  });

  it('gives up waiting after the limit, so a stuck show never holds the 3D back', async () => {
    html.dataset.ink = 'playing';
    const wait = inkSettled(5000);
    expect(await settled(wait)).toBe(false);
    await vi.advanceTimersByTimeAsync(5000);
    expect(await settled(wait)).toBe(true);
  });
});
