// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { inkSettled, nameReady } from './settled';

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

describe('nameReady', () => {
  it('resolves at once when there is no show to wait for', async () => {
    expect(await settled(nameReady())).toBe(true);
  });

  it('waits until the show has started', async () => {
    html.dataset.ink = 'full';
    const wait = nameReady();
    expect(await settled(wait)).toBe(false);
    html.dataset.ink = 'playing';
    expect(await settled(wait)).toBe(true);
  });

  it('waits for the fonts', async () => {
    let loaded = () => {};
    Object.defineProperty(document, 'fonts', { configurable: true, value: { ready: new Promise<void>((r) => { loaded = r; }) } });
    const wait = nameReady();
    expect(await settled(wait)).toBe(false);
    loaded();
    expect(await settled(wait)).toBe(true);
    Reflect.deleteProperty(document, 'fonts');
  });

  it('gives up waiting after the time limit', async () => {
    html.dataset.ink = 'quick';
    const wait = nameReady(4000);
    await vi.advanceTimersByTimeAsync(3999);
    expect(await settled(wait)).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await settled(wait)).toBe(true);
  });

  it('stops watching for the show once the time limit has passed', async () => {
    html.dataset.ink = 'full';
    const stopped = vi.spyOn(MutationObserver.prototype, 'disconnect');
    try {
      const wait = nameReady(4000);
      await vi.advanceTimersByTimeAsync(4000);
      expect(await settled(wait)).toBe(true);
      expect(stopped).toHaveBeenCalledTimes(1);
    } finally {
      stopped.mockRestore();
    }
  });

  it('leaves no timer running once the name is ready', async () => {
    html.dataset.ink = 'full';
    const wait = nameReady(4000);
    expect(vi.getTimerCount()).toBe(1);
    html.dataset.ink = 'playing';
    expect(await settled(wait)).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
});
