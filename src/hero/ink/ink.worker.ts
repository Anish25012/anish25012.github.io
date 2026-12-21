import { createEngine, type Engine, type EngineEvent, type EngineSetup } from './engine';
import { whenSmooth } from './smoothly';
import type { Ctx2D } from './types';

/**
 * The ink animation's worker: it owns the two canvases (handed over by sequence.ts with
 * transferControlToOffscreen) and draws every frame of the show here, off the page's
 * main thread, which is busy loading the sakura world during these seconds.
 */
export type ToWorker =
  | { type: 'init'; name: OffscreenCanvas; fx: OffscreenCanvas }
  | { type: 'play'; id: number; setup: EngineSetup }
  | { type: 'finish'; id: number; at: number }
  | { type: 'seam'; value: number }
  | { type: 'stop' };

/** 'start': the show's clock starts now (absolute ms); the page times its own parts by it. */
export type FromWorker = (EngineEvent | { type: 'start'; startAt: number }) & { id: number };

/** The bits of the worker's global scope used here (the project's types are the page's). */
interface WorkerScope {
  onmessage: ((event: MessageEvent<ToWorker>) => void) | null;
  postMessage(message: FromWorker): void;
  requestAnimationFrame?: (fn: () => void) => number;
  cancelAnimationFrame?: (handle: number) => void;
}
const scope = self as unknown as WorkerScope;
let nameCanvas: OffscreenCanvas | null = null;
let fxCanvas: OffscreenCanvas | null = null;
let engine: Engine | null = null;
let playing = 0;
let startAt = 0;
let pending = 0;

/** The shared clock: ms since the page's start of the show, the same on both threads. */
const clock = () => performance.timeOrigin + performance.now() - startAt;
const nextFrame = (fn: () => void): number =>
  scope.requestAnimationFrame ? scope.requestAnimationFrame(fn) : Number(setTimeout(fn, 16));
const cancelFrame = (handle: number) => (scope.cancelAnimationFrame ? scope.cancelAnimationFrame(handle) : clearTimeout(handle));

function tick() {
  pending = 0;
  if (!engine) return;
  if (engine.frame(clock())) pending = nextFrame(tick);
  else engine = null;
}

function stop() {
  if (pending) cancelFrame(pending);
  pending = 0;
  engine = null;
  nameCanvas?.getContext('2d')?.clearRect(0, 0, nameCanvas.width, nameCanvas.height);
  fxCanvas?.getContext('2d')?.clearRect(0, 0, fxCanvas.width, fxCanvas.height);
}

scope.onmessage = (event: MessageEvent<ToWorker>) => {
  const message = event.data;
  if (message.type === 'init') {
    nameCanvas = message.name;
    fxCanvas = message.fx;
  } else if (message.type === 'play' && nameCanvas && fxCanvas) {
    stop();
    const { setup } = message;
    const { layout } = setup;
    playing = message.id;
    nameCanvas.width = Math.round(layout.box.width * layout.dpr);
    nameCanvas.height = Math.round(layout.box.height * layout.dpr);
    fxCanvas.width = Math.round(layout.width * layout.fxScale);
    fxCanvas.height = Math.round(layout.height * layout.fxScale);
    const id = message.id;
    engine = createEngine(
      setup,
      { name: nameCanvas.getContext('2d') as Ctx2D, fx: fxCanvas.getContext('2d') as Ctx2D },
      (w, h) => new OffscreenCanvas(w, h),
      (e) => scope.postMessage({ ...e, id } satisfies FromWorker),
    );
    // The engine has drawn everything once (its warm-up), and the page is still painting
    // its stills: the GPU works through both for a few hundred ms. The drop waits for
    // frames to flow smoothly again, so it starts on a ready frame (smoothly.ts).
    whenSmooth(nextFrame, (handle) => { pending = handle; }, () => {
      pending = 0;
      if (!engine || playing !== id) return;
      startAt = performance.timeOrigin + performance.now();
      scope.postMessage({ type: 'start', id, startAt });
      tick();
    });
  } else if (message.type === 'finish' && engine && message.id === playing) {
    engine.finish(performance.timeOrigin + performance.now() - startAt);
  } else if (message.type === 'seam') {
    engine?.setSeam(message.value);
  } else if (message.type === 'stop') {
    stop();
  }
};
