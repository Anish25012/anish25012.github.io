import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { whenOver } from './whenover';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

/** Has the promise settled, and how, after the pending microtasks have run? */
async function state(promise: Promise<unknown>) {
  let result = 'waiting';
  promise.then(() => { result = 'over'; }, () => { result = 'rejected'; });
  await vi.advanceTimersByTimeAsync(0);
  return result;
}

describe('whenOver', () => {
  it('is over as soon as everything it waits for has resolved', async () => {
    expect(await state(whenOver([Promise.resolve(1), undefined, Promise.resolve()], 2000))).toBe('over');
  });

  it('goes ahead when a wait fails: a font that cannot be fetched must not hold the name back', async () => {
    const font = Promise.reject(new DOMException('A network error occurred.', 'NetworkError'));
    expect(await state(whenOver([font, Promise.resolve()], 2000))).toBe('over');
  });

  it('still waits for the others when one has failed', async () => {
    let arrive!: () => void;
    const slow = new Promise<void>((done) => { arrive = done; });
    const waiting = whenOver([Promise.reject(new Error('no font')), slow], 2000);
    expect(await state(waiting)).toBe('waiting');
    arrive();
    expect(await state(waiting)).toBe('over');
  });

  it('gives up waiting after the limit, and not before', async () => {
    const waiting = whenOver([new Promise(() => undefined)], 2000);
    await vi.advanceTimersByTimeAsync(1999);
    expect(await state(waiting)).toBe('waiting');
    await vi.advanceTimersByTimeAsync(1);
    expect(await state(waiting)).toBe('over');
  });

  it('leaves no timer running once everything is over', async () => {
    await whenOver([Promise.resolve()], 2000);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('is over at once with nothing to wait for', async () => {
    expect(await state(whenOver([], 2000))).toBe('over');
  });
});
