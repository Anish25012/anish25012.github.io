/**
 * Asks a worker whether WebGL2 works and which GPU draws it, so the page's main thread
 * never blocks on it (opening a WebGL context takes ~0.15-0.6 s).
 *
 * Resolves to the answer when the worker could open a WebGL2 context, and to null
 * otherwise: no workers, no OffscreenCanvas WebGL (older Safari), an error, or no WebGL2
 * at all. Those can't be told apart from here, so the caller checks on the main thread
 * then.
 */
export function probeGpu(timeoutMs = 2000): Promise<{ webgl2: true; renderer: string } | null> {
  return new Promise((resolve) => {
    let worker: Worker | undefined;
    const done = (answer: { webgl2: true; renderer: string } | null) => {
      window.clearTimeout(timer);
      worker?.terminate();
      resolve(answer);
    };
    const timer = window.setTimeout(() => done(null), timeoutMs);
    try {
      if (typeof OffscreenCanvas === 'undefined') return done(null);
      worker = new Worker(new URL('./gpuprobe.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (event: MessageEvent<{ webgl2: boolean; renderer: string }>) =>
        done(event.data?.webgl2 ? { webgl2: true, renderer: String(event.data.renderer ?? '') } : null);
      worker.onerror = () => done(null);
    } catch {
      done(null);
    }
  });
}
