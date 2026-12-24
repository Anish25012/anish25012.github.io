import type { EngineEvent, EngineSetup, InkGlyphs, InkLayout } from './engine';
import { whenSmooth } from './smoothly';
import { FULL, QUICK, REVEAL_EASE_CSS, type InkKind } from './timing';
import type { FromWorker, ToWorker } from './ink.worker';
import { NAME } from './name';
import { whenOver } from './whenover';
import type { InkQuality } from './types';

/**
 * The name's ink animation on the hero: the stage manager. It waits for the stills and
 * the brush font, draws the glyphs the page will show (so the writing ends exactly on
 * the real text), and hands them to the engine, in a worker where it can. The page's own
 * parts (the real text taking over, the seal's thud, the tagline and the scroll hint)
 * are Web Animations timed from the same start, so they stay in step without a frame
 * loop on this thread.
 *
 * html[data-ink] says where things stand (set before first paint in index.astro):
 * full | quick (waiting to play), playing, done, or fade (reduced motion: CSS only).
 */
export interface Ink {
  /** Jump to the finished name now (a scroll, a key, leaving the hero). */
  finish(): void;
  /** Hide the name, before the picture for the cut closing back onto the hero is taken. */
  hide(): void;
  /** Play the quick version (back at the hero, or the seal hovered). */
  replay(): void;
  setSeam(seam: number): void;
}

const SEEN_KEY = 'aj-ink-seen';
const html = document.documentElement;

/** The quality of the splatter and petals: lighter on phones and modest machines. */
function chooseQuality(): InkQuality {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const phone = window.matchMedia('(max-width: 700px), (pointer: coarse)').matches;
  return phone || (nav.hardwareConcurrency ?? 8) <= 4 || (nav.deviceMemory ?? 8) <= 4 ? 'lite' : 'full';
}

/**
 * The least time between two frames of the show, where the page has found modest graphics
 * (the lighter 3D, the recordings or the stills: the hero's data-tier). A 144 Hz screen asks
 * for 144 frames a second, more than such graphics can finish, so the show and everything
 * under it stuttered; this draws it at most about 85 times a second there (72 on that
 * screen), and at the screen's own rate everywhere else.
 */
export const MODEST_PACE_MS = 11.5;
export const paceFor = (tier: string | undefined) => (tier === 'lite' || tier === 'recorded' || tier === 'fallback' ? MODEST_PACE_MS : 0);

/** Draws text the way the page does: same font, same baseline, opaque on transparency. */
function drawGlyphs(root: HTMLElement, box: InkLayout['box'], scale: number, origin: DOMRect) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(box.width * scale);
  canvas.height = Math.round(box.height * scale);
  const ctx = canvas.getContext('2d', { willReadFrequently: scale === 1 })!;
  ctx.scale(scale, scale);
  ctx.translate(-box.left, -box.top);
  ctx.fillStyle = '#000';
  const name = { canvas, glyphs: [] as GlyphBox[] };

  // The name in brush ink as the page sets it in Yuji Boku (the unseen copy), piece by
  // piece where the page put each piece, moved onto the serif name it dries into.
  const title = root.querySelector<HTMLElement>('[data-ink-name]')!;
  const brush = root.querySelector<HTMLElement>('[data-ink-brush]')!;
  const at = brush.getBoundingClientRect();
  const to = title.getBoundingClientRect();
  const dx = to.left - at.left;
  const dy = to.top - at.top;
  ctx.font = `400 ${getComputedStyle(brush).fontSize} "Yuji Boku"`;
  ctx.textBaseline = 'alphabetic';
  for (const part of brush.querySelectorAll<HTMLElement>('[data-brush]')) {
    const text = part.textContent ?? '';
    if (!text.trim()) continue;
    const r = part.getBoundingClientRect();
    const m = ctx.measureText(text);
    const x = r.left + dx - origin.left;
    const top = r.top + dy - origin.top;
    const baseline = top + m.fontBoundingBoxAscent;
    ctx.fillText(text, x, baseline);
    for (let i = 0; i < text.length; i++) {
      const x0 = x + ctx.measureText(text.slice(0, i)).width;
      const x1 = x + ctx.measureText(text.slice(0, i + 1)).width;
      name.glyphs.push({ x0, y0: top, x1, y1: baseline + m.fontBoundingBoxDescent });
    }
  }
  return { ctx, name };
}

interface GlyphBox { x0: number; y0: number; x1: number; y1: number }

/** The katakana in brush letters, each centred on the cell the page shows. */
function drawKana(root: HTMLElement, ctx: CanvasRenderingContext2D, origin: DOMRect): GlyphBox[] {
  const kana = root.querySelector<HTMLElement>('[data-kana]')!;
  const glyphs: GlyphBox[] = [];
  ctx.font = `400 ${getComputedStyle(kana).fontSize} "Yuji Boku"`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  for (const cell of kana.querySelectorAll<HTMLElement>('.hero__kana-char')) {
    const r = cell.getBoundingClientRect();
    const cx = r.left + r.width / 2 - origin.left;
    const cy = r.top + r.height / 2 - origin.top;
    const m = ctx.measureText(cell.textContent ?? '');
    const lift = (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent) / 2 - m.fontBoundingBoxAscent;
    ctx.fillText(cell.textContent ?? '', cx, cy - lift);
    glyphs.push({ x0: r.left - origin.left, y0: r.top - origin.top, x1: r.right - origin.left, y1: r.bottom - origin.top });
  }
  return glyphs;
}

/** Both sets of glyphs, as images at the canvas's pixels and as masks at CSS px. */
async function renderGlyphs(root: HTMLElement, box: InkLayout['box'], dpr: number): Promise<{ name: InkGlyphs; kana: InkGlyphs }> {
  const origin = root.getBoundingClientRect();
  const layer = (which: 'name' | 'kana', scale: number) => {
    const { ctx, name } = drawGlyphs(root, box, scale, origin);
    if (which === 'name') return { canvas: name.canvas, glyphs: name.glyphs };
    ctx.clearRect(box.left, box.top, box.width, box.height);
    ctx.fillStyle = '#000';
    const glyphs = drawKana(root, ctx, origin);
    return { canvas: name.canvas, glyphs };
  };
  const toMask = (canvas: HTMLCanvasElement, glyphs: GlyphBox[]) => ({
    alpha: canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data,
    stride: 4,
    offset: 3,
    width: canvas.width,
    height: canvas.height,
    glyphs: glyphs.map((g) => ({ x0: g.x0 - box.left, y0: g.y0 - box.top, x1: g.x1 - box.left, y1: g.y1 - box.top })),
  });
  const result = {} as { name: InkGlyphs; kana: InkGlyphs };
  for (const which of ['name', 'kana'] as const) {
    const sharp = layer(which, dpr);
    const plain = layer(which, 1);
    result[which] = { image: await createImageBitmap(sharp.canvas), mask: toMask(plain.canvas, plain.glyphs) };
  }
  return result;
}

/** Where everything goes: the name's canvas box, the drop, the sweeps (CSS px of the hero). */
/**
 * Where the reveal's wipe runs, in viewport px: from just left of the name and katakana
 * to just right of them. Also how far the shine leads its edge.
 */
function revealSpan(root: HTMLElement) {
  const title = root.querySelector<HTMLElement>('[data-ink-name]')!;
  const kana = root.querySelector<HTMLElement>('[data-kana]')!;
  const boxes = [title, kana].map((el) => el.getBoundingClientRect());
  const em = parseFloat(getComputedStyle(title).fontSize);
  return {
    from: Math.min(...boxes.map((b) => b.left)) - em * 0.2,
    to: Math.max(...boxes.map((b) => b.right)) + em * 0.2,
    lead: em * 0.12,
  };
}

function measure(root: HTMLElement): InkLayout {
  const origin = root.getBoundingClientRect();
  const span = revealSpan(root);
  const title = root.querySelector<HTMLElement>('[data-ink-name]')!.getBoundingClientRect();
  const kana = root.querySelector<HTMLElement>('[data-kana]')!.getBoundingClientRect();
  const em = title.height;
  const pad = em * 0.3;
  const left = Math.min(title.left, kana.left) - origin.left - pad;
  const top = Math.min(title.top, kana.top) - origin.top - pad;
  const right = Math.max(title.right, kana.right) - origin.left + pad;
  const bottom = Math.max(title.bottom, kana.bottom) - origin.top + pad;
  const width = origin.width;
  const height = origin.height;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const midY = title.top - origin.top + title.height * 0.55;
  const phone = width < 700;
  return {
    width,
    height,
    dpr,
    fxScale: Math.min(1, dpr) * (phone ? 0.75 : 0.6),
    box: { left: Math.floor(left), top: Math.floor(top), width: Math.ceil(right - left), height: Math.ceil(bottom - top) },
    drop: { x: width * (phone ? 0.5 : 0.62), y: height * 0.76 },
    bloom: Math.min(width * 0.55, 620),
    // One stroke, rising from off the bottom left, through where the name will be, and
    // off the far side: the name is then written in its wake.
    sweep: [
      { x: -width * 0.12, y: midY + em * 1.5 },
      { x: width * 0.3, y: midY + em * 0.25 },
      { x: width * 0.7, y: midY - em * 0.3 },
      { x: width * 1.12, y: midY - em * 1.1 },
    ],
    sweepWidth: em * (phone ? 1.05 : 0.85),
    quickSweep: [
      { x: left - em * 0.6, y: midY + em * 0.1 },
      { x: (left + right) / 2, y: midY - em * 0.05 },
      { x: right + em * 0.6, y: midY - em * 0.15 },
    ],
    quickWidth: em * 1.35,
    reveal: { from: span.from - origin.left, to: span.to - origin.left, lead: span.lead },
  };
}

/** The drawing side: a worker with the canvases handed to it, or this thread if it can't. */
interface Painter {
  /** Starts the show; the painter says when its clock starts, with a 'start' event. */
  play(id: number, setup: EngineSetup): void;
  finish(id: number): void;
  seam(value: number): void;
  stop(): void;
}

function workerPainter(nameEl: HTMLCanvasElement, fxEl: HTMLCanvasElement, emit: (e: FromWorker) => void, failed: () => void): Painter | null {
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined' || !('transferControlToOffscreen' in nameEl)) return null;
  // Check the worker can draw text-free 2D at all (some browsers lack OffscreenCanvas 2D).
  try {
    if (!new OffscreenCanvas(1, 1).getContext('2d')) return null;
  } catch {
    return null;
  }
  const worker = new Worker(new URL('./ink.worker.ts', import.meta.url), { type: 'module' });
  const name = nameEl.transferControlToOffscreen();
  const fx = fxEl.transferControlToOffscreen();
  const send = (message: ToWorker, transfer: Transferable[] = []) => worker.postMessage(message, transfer);
  send({ type: 'init', name, fx }, [name, fx]);
  worker.onmessage = (event: MessageEvent<FromWorker>) => emit(event.data);
  // Its code not fetched, or an error inside it: no message will ever come.
  worker.onerror = failed;
  return {
    play(id, setup) {
      const images = [setup.name.image, setup.kana.image] as ImageBitmap[];
      const buffers = [setup.name.mask.alpha, setup.kana.mask.alpha].map((a) => (a as Uint8ClampedArray).buffer as ArrayBuffer);
      send({ type: 'play', id, setup }, [...images, ...buffers]);
    },
    finish: (id) => send({ type: 'finish', id, at: performance.timeOrigin + performance.now() }),
    seam: (value) => send({ type: 'seam', value }),
    stop: () => send({ type: 'stop' }),
  };
}

async function mainPainter(nameEl: HTMLCanvasElement, fxEl: HTMLCanvasElement, emit: (e: FromWorker) => void): Promise<Painter> {
  const { createEngine } = await import('./engine');
  let engine: ReturnType<typeof createEngine> | null = null;
  let frame = 0;
  let startAt = 0;
  const clock = () => performance.timeOrigin + performance.now() - startAt;
  const stop = () => {
    cancelAnimationFrame(frame);
    engine = null;
  };
  return {
    play(id, setup) {
      stop();
      const { layout } = setup;
      nameEl.width = Math.round(layout.box.width * layout.dpr);
      nameEl.height = Math.round(layout.box.height * layout.dpr);
      fxEl.width = Math.round(layout.width * layout.fxScale);
      fxEl.height = Math.round(layout.height * layout.fxScale);
      engine = createEngine(
        setup,
        { name: nameEl.getContext('2d')!, fx: fxEl.getContext('2d')! },
        (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h }),
        (e: EngineEvent) => emit({ ...e, id }),
      );
      const tick = () => {
        if (engine?.frame(clock())) frame = requestAnimationFrame(tick);
      };
      // As in the worker: start the clock once frames flow smoothly after the warm-up.
      whenSmooth(requestAnimationFrame, (handle) => { frame = handle; }, () => {
        if (!engine) return;
        startAt = performance.timeOrigin + performance.now();
        emit({ type: 'start', id, startAt });
        tick();
      });
    },
    finish: () => engine?.finish(clock()),
    seam: (value) => engine?.setSeam(value),
    stop,
  };
}

export function mountInk(root: HTMLElement, seam: () => number): Ink {
  const nameCanvas = root.querySelector<HTMLCanvasElement>('[data-ink-canvas="name"]');
  const fxCanvas = root.querySelector<HTMLCanvasElement>('[data-ink-canvas="fx"]');
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  const inert: Ink = { finish() {}, hide() {}, replay() {}, setSeam() {} };
  const first = html.dataset.ink;
  // Once the first show has finished, data-ink-shown stays: the stop bar (hero.css) waits
  // for it, then fades in once; later replays (the seal, coming back) leave it alone.
  const markShown = () => {
    if (html.dataset.ink !== 'done') return false;
    html.dataset.inkShown = '';
    return true;
  };
  if (!markShown()) {
    const watch = new MutationObserver(() => markShown() && watch.disconnect());
    watch.observe(html, { attributes: true, attributeFilter: ['data-ink'] });
  }
  if (!nameCanvas || !fxCanvas || first === 'fade' || first === undefined) {
    return inert;
  }

  const quality = chooseQuality();
  const debug = new URLSearchParams(location.search).has('debug');
  let painter: Painter | Promise<Painter> | null = null;
  /** The worker that draws the show has failed. Its canvases cannot be taken back, so no
   *  show can be drawn again on this page: the finished name stands in for every one. */
  let broken = false;
  let id = 0;
  let current: { id: number; kind: InkKind; startAt: number; asked: number; parts: Animation[]; dry: boolean } | null = null;

  const real = () => [...root.querySelectorAll<HTMLElement>('[data-ink-set]')];
  const sheen = root.querySelector<HTMLElement>('[data-ink-sheen]');
  /** The last show's page animations, still playing out after it settled. */
  let lingering: Animation[] = [];
  const seal = root.querySelector<HTMLElement>('[data-hero-seal]');
  const intro = root.querySelector<HTMLElement>('.hero__intro');
  const hint = document.querySelector<HTMLElement>('[data-scroll-hint]');

  function onEvent(e: FromWorker) {
    if (!current || e.id !== current.id) return;
    if (e.type === 'start') {
      if (debug) console.info(`ink: started ${Math.round(e.startAt - current.asked)} ms after play`);
      current.startAt = e.startAt;
      current.parts = scheduleParts(current.kind, e.startAt);
      const T = current.kind === 'full' ? FULL : QUICK;
      handOver(Math.max(0, e.startAt + T.reveal[0] - (performance.timeOrigin + performance.now())));
    } else if (e.type === 'dry') handOver();
    else if (e.type === 'idle') {
      if (debug) console.info(`ink: ${current.kind}, ${e.frames} frames, worst gap ${e.worst} ms at ${e.worstAt} ms, slowest draw ${e.drawMs} ms (${quality})`);
      settle();
    }
  }

  const getPainter = async (): Promise<Painter> => {
    painter ??= workerPainter(nameCanvas, fxCanvas, onEvent, () => {
      broken = true;
      if (html.dataset.ink !== 'done') finish();
    }) ?? mainPainter(nameCanvas, fxCanvas, onEvent);
    return painter;
  };

  /**
   * The show's last beat: a bright shine sweeps left to right across the dried gold and the
   * serif name appears right behind the light. One hard edge wipes across the name and the
   * katakana (FULL.reveal): left of it the serif lockup, lit by its own sheen just behind
   * the edge; right of it the gold on the canvas, whose shine (engine.ts) runs the same way
   * on the same clock and easing. `delay` is ms from now.
   */
  function handOver(delay = 0) {
    if (!current || current.dry) return;
    current.dry = true;
    const T = current.kind === 'full' ? FULL : QUICK;
    const timing: KeyframeAnimationOptions = {
      duration: T.reveal[1] - T.reveal[0], delay, easing: REVEAL_EASE_CSS, fill: 'both',
    };
    const { from, to, lead } = revealSpan(root);
    // Polygons reaching far past the element, cut at screen x (in the element's own px).
    const F = 10000;
    const keep = (x: number) => `polygon(${-F}px ${-F}px, ${x}px ${-F}px, ${x}px ${F}px, ${-F}px ${F}px)`;
    const drop = (x: number) => `polygon(${x}px ${-F}px, ${F}px ${-F}px, ${F}px ${F}px, ${x}px ${F}px)`;
    for (const el of real()) {
      const left = el.getBoundingClientRect().left;
      current.parts.push(el.animate([
        { opacity: 1, clipPath: keep(from - left) },
        { opacity: 1, clipPath: keep(to - left) },
      ], timing));
    }
    // The serif's wide gold glow spreads past its letters, so the wipe's edge would cut it
    // in a straight line (it read as the edge of a box). Hold it off while the edge runs,
    // so only the letters change, then let it bloom as the shine leaves (--glow, hero.css).
    const wipe = T.reveal[1] - T.reveal[0];
    const bloom = 450;
    current.parts.push(root.animate([
      { '--glow': 0 },
      { '--glow': 0, offset: wipe / (wipe + bloom), easing: 'cubic-bezier(0.3, 0, 0.3, 1)' },
      { '--glow': 1 },
    ], { duration: wipe + bloom, delay, fill: 'both' }));
    const left = nameCanvas!.getBoundingClientRect().left;
    current.parts.push(nameCanvas!.animate([{ clipPath: drop(from - left) }, { clipPath: drop(to - left) }], timing));
    if (sheen) {
      // The sheen's band is drawn at the middle of a background 2.6 times the element's
      // width (hero.css): place that middle on the shine's centre, edge + lead.
      const box = sheen.getBoundingClientRect();
      const at = (x: number) => `${x + lead - box.left - 1.3 * box.width}px 0`;
      current.parts.push(sheen.animate([
        { backgroundPosition: at(from) },
        { backgroundPosition: at(to) },
      ], timing));
      // Once past the name, the light fades rather than resting on its last letters.
      current.parts.push(sheen.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 300, delay: delay + (T.reveal[1] - T.reveal[0]) - 120, fill: 'both',
      }));
    }
  }

  /** All done: the canvases go, and the page's parts are left to their CSS. */
  function settle() {
    if (!current) return;
    handOver();
    const parts = current.parts;
    current = null;
    // The real text is shown by its CSS once done; the canvas goes at once. The page's
    // parts still running (the sheen, the tagline) play out, then let go.
    nameCanvas!.getAnimations().forEach((a) => a.cancel());
    html.dataset.ink = 'done';
    lingering = parts;
    // (Not the canvas's wipe, cancelled just above: a cancelled animation's `finished` is
    // a new promise that never settles, so waiting on it left every part in place for
    // good, the name's wipe among them, whose last frame cuts the glow off in a straight
    // edge just past the final letter.)
    const running = parts.filter((a) => a.playState !== 'idle');
    void Promise.all(running.map((a) => a.finished.catch(() => undefined))).then(() => {
      if (lingering !== parts) return;
      lingering = [];
      for (const a of parts) a.cancel();
    });
  }

  /** The seal, the tagline and the hint, timed from the start by the compositor. */
  function scheduleParts(kind: InkKind, startAt: number): Animation[] {
    const T = kind === 'full' ? FULL : QUICK;
    const at = (ms: number) => Math.max(0, startAt + ms - (performance.timeOrigin + performance.now()));
    const parts: Animation[] = [];
    if (seal) {
      parts.push(seal.animate([
        { opacity: 0, transform: 'scale(1.9) rotate(-10deg)' },
        { opacity: 1, transform: 'scale(0.92) rotate(1deg)', offset: 0.55 },
        { opacity: 1, transform: 'scale(1.04)', offset: 0.8 },
        { opacity: 1, transform: 'none' },
      ], { duration: 380, delay: at(T.seal), easing: 'cubic-bezier(0.5, 0, 0.75, 0)', fill: 'both' }));
    }
    if (intro) {
      parts.push(intro.animate([{ opacity: 0, transform: 'translateY(0.6em)' }, { opacity: 1, transform: 'none' }], {
        duration: kind === 'full' ? 700 : 450, delay: at(T.tagline), easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)', fill: 'both',
      }));
    }
    if (hint) {
      parts.push(hint.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: at(T.tagline + 250), fill: 'both' }));
    }
    return parts;
  }

  async function play(kind: InkKind) {
    if (calm.matches || broken) {
      html.dataset.ink = 'done';
      return;
    }
    const mine = ++id;
    current?.parts.forEach((a) => a.cancel());
    lingering.forEach((a) => a.cancel());
    lingering = [];
    html.dataset.ink = kind;
    current = null;
    try {
      const layout = measure(root);
      const glyphs = await renderGlyphs(root, layout.box, layout.dpr);
      const p = await getPainter();
      if (mine !== id) return;
      placeName(layout);
      current = { id: mine, kind, startAt: 0, asked: performance.timeOrigin + performance.now(), parts: [], dry: false };
      html.dataset.ink = 'playing';
      p.play(mine, { kind, quality, pace: paceFor(root.dataset.tier), seed: 20261221 + mine, layout, name: glyphs.name, kana: glyphs.kana, seam: seam() });
    } catch {
      // The show cannot be drawn (its code was not fetched, the browser refused the
      // picture of the letters): the finished name at once. Left as it was, the name
      // stayed hidden, and with it the tagline, the stop bar and the journey's start.
      if (mine !== id) return;
      current = null;
      html.dataset.ink = 'done';
      return;
    }
    if (kind === 'full') {
      try { localStorage.setItem(SEEN_KEY, '1'); } catch { /* storage blocked */ }
    }
  }

  /** The name's canvas sits in .hero__name: place it over the box measured in the hero. */
  function placeName(layout: InkLayout) {
    const holder = root.querySelector<HTMLElement>('[data-hero-name]')!.getBoundingClientRect();
    const origin = root.getBoundingClientRect();
    Object.assign(nameCanvas!.style, {
      left: `${layout.box.left - (holder.left - origin.left)}px`,
      top: `${layout.box.top - (holder.top - origin.top)}px`,
      width: `${layout.box.width}px`,
      height: `${layout.box.height}px`,
    });
  }

  function finish() {
    id++;
    for (const a of lingering) a.finish();
    for (const a of lingering) a.cancel();
    lingering = [];
    nameCanvas!.getAnimations().forEach((a) => a.cancel());
    if (html.dataset.ink === 'done') return;
    const was = current;
    current = null;
    html.dataset.ink = 'done';
    if (was) {
      for (const a of was.parts) a.finish();
      for (const a of was.parts) a.cancel();
    }
    // (No painter to stop when its code could not be fetched: the name is shown all the same.)
    void getPainter().then((p) => p.stop(), () => undefined);
  }

  // A scroll, swipe or key press during the show jumps to the finished name.
  const skip = (e: Event) => {
    if (e instanceof KeyboardEvent && (e.key === 'Tab' || e.key === 'Shift')) return;
    if (html.dataset.ink !== 'done') finish();
  };
  for (const type of ['wheel', 'touchmove', 'keydown'] as const) window.addEventListener(type, skip, { passive: true });

  // The first show starts once the stills and the fonts are ready (a few hundred ms
  // at most; it then covers the world's loading), or after 2 s whatever happens. And
  // whatever happens includes a font that cannot be fetched at all (a font blocker, a
  // dropped connection): its promise rejects, which used to stop the show from ever
  // starting. The name then waited 7 s for the CSS safety net, and the journey for a scroll.
  const stills = [...root.querySelectorAll<HTMLImageElement>('.hero__fallback img')];
  void whenOver([
    document.fonts?.load(`1em "Yuji Boku"`, NAME),
    // The katakana row and the name it lands on are set in Zen Old Mincho.
    document.fonts?.load(`700 1em "Zen Old Mincho"`, `${NAME}アニーシュ・ジョー`),
    ...stills.map((img) => img.decode()),
  ], 2000).then(() => {
    if (html.dataset.ink === 'full' || html.dataset.ink === 'quick') void play(html.dataset.ink);
  });

  // Hovering (or tapping) the seal plays the quick version again, once the name is at rest.
  seal?.addEventListener('pointerenter', () => {
    if (html.dataset.ink === 'done' && html.dataset.stage !== 'world') void play('quick');
  });

  return {
    finish,
    hide() {
      finish();
      html.dataset.ink = 'quick';
    },
    replay() {
      if (calm.matches) html.dataset.ink = 'done';
      else void play('quick');
    },
    setSeam(value) {
      if (painter && current) void getPainter().then((p) => p.seam(value));
    },
  };
}
