import { afterEach, describe, expect, it, vi } from 'vitest';
import { probeGpu } from './gpuprobe';

describe('probeGpu', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('answers null (check on the main thread) without OffscreenCanvas', async () => {
    vi.stubGlobal('OffscreenCanvas', undefined);
    await expect(probeGpu()).resolves.toBeNull();
  });

  it("trusts only the worker's yes", async () => {
    const answers: unknown[] = [{ webgl2: true, renderer: 'NVIDIA GeForce' }, { webgl2: false, renderer: '' }];
    const terminate = vi.fn();
    vi.stubGlobal('OffscreenCanvas', class {});
    vi.stubGlobal('Worker', class {
      onmessage: ((e: { data: unknown }) => void) | null = null;
      onerror: (() => void) | null = null;
      terminate = terminate;
      constructor() {
        const data = answers.shift();
        queueMicrotask(() => this.onmessage?.({ data }));
      }
    });
    await expect(probeGpu()).resolves.toEqual({ webgl2: true, renderer: 'NVIDIA GeForce' });
    await expect(probeGpu()).resolves.toBeNull();
    expect(terminate).toHaveBeenCalledTimes(2);
  });

  it('gives up (null) when the worker never answers', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('OffscreenCanvas', class {});
    vi.stubGlobal('Worker', class { onmessage = null; onerror = null; terminate() {} });
    const answer = probeGpu(500);
    vi.advanceTimersByTime(500);
    await expect(answer).resolves.toBeNull();
  });
});
