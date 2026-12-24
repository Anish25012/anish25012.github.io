import { createInkFx, type InkFx } from './fx';
import { strokesFromMask, type GlyphMask } from './strokes';
import { createWriter, type Writer } from './writer';
import { FULL, QUICK, REVEAL_EASE, cubicBezier, type InkKind } from './timing';
import type { Ctx2D, InkLook, InkQuality, MakeCanvas, Pt } from './types';

export type { InkKind } from './timing';

/**
 * The ink animation's engine: one clock drives the drop, bloom, splash and sweep (fx.ts),
 * the brush painting the name and its katakana in liquid gold (writer.ts), its drying,
 * and the shine that sweeps across it as the serif name is revealed behind the light.
 * It runs in a Web Worker (ink.worker.ts) where it can, so the page's busy first seconds
 * can't make it stutter, and on the main thread otherwise (sequence.ts). Everything is a
 * function of the time since the start, so late or dropped frames never change the show.
 * The times are in timing.ts.
 */
/** Where things are, in CSS px of the hero (the fx canvas covers the hero exactly). */
export interface InkLayout {
  width: number;
  height: number;
  /** Device pixels per CSS px for the writing (full sharpness). */
  dpr: number;
  /** Canvas pixels per CSS px for the effects (soft shapes: a lower resolution is fine). */
  fxScale: number;
  /** The name canvas's place in the hero, and its size (CSS px). */
  box: { left: number; top: number; width: number; height: number };
  /** Where the drop falls into the lake, and how wide its bloom grows. */
  drop: Pt;
  bloom: number;
  /** The giant brush stroke: its centreline and width. */
  sweep: Pt[];
  sweepWidth: number;
  /** The quick version's sweep, along the name. */
  quickSweep: Pt[];
  quickWidth: number;
  /**
   * The reveal (hero CSS px): the page's wipe runs from `from` to `to` (sequence.ts), and
   * the shine's centre runs `lead` px ahead of it, so the serif name appears just behind
   * the light.
   */
  reveal: { from: number; to: number; lead: number };
}

/** The glyphs, drawn opaque on transparency at the name canvas's pixel size. */
export interface InkGlyphs {
  image: CanvasImageSource;
  /** A copy at CSS px for finding the strokes (alpha only matters), with each glyph's box. */
  mask: GlyphMask;
}

export interface EngineSetup {
  kind: InkKind;
  quality: InkQuality;
  seed: number;
  layout: InkLayout;
  name: InkGlyphs;
  kana: InkGlyphs;
  /** The day/night seam, 0..1 across the hero (below 0: all night; above 1: all day). */
  seam: number;
  /**
   * The least time between two drawn frames, in ms (none if absent or 0). On modest
   * graphics behind a fast screen the show would otherwise be drawn 144 times a second,
   * more than the graphics process can finish, and everything on the page stutters.
   */
  pace?: number;
}

export interface EngineCanvases {
  name: Ctx2D;
  fx: Ctx2D;
}

/** Messages from the engine to the page. */
export type EngineEvent = { type: 'dry' } | { type: 'idle'; frames: number; worst: number; worstAt: number; drawMs: number };

export const DAY: InkLook = { ink: '#16100d', wet: '#2e2420', rim: null, gold: '#d9ae4a' };
export const NIGHT: InkLook = { ink: '#24150f', wet: '#3d2b22', rim: '#ffcd82', gold: '#ffbe5c' };
/** The name's liquid gold by day: deep enough to read against the pale sky. */
export const GOLD_DAY: InkLook = { ink: '#86591a', wet: '#e3a933', rim: null, gold: '#ffd98a', deep: '#2a1904', shine: '#fff6d8' };
/** The name's liquid gold at night: brighter, and lantern-lit. */
export const GOLD_NIGHT: InkLook = { ink: '#a87a30', wet: '#ffcf5e', rim: '#ffcf8a', gold: '#ffe6a6', deep: '#1c0e03', shine: '#fffaf0' };

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const span = (now: number, [a, b]: readonly [number, number]) => clamp01((now - a) / (b - a));
const revealEase = cubicBezier(...REVEAL_EASE);

export interface Engine {
  /** Draws the frame at `now` (ms after the start). Returns false once there is nothing left to draw. */
  frame(now: number): boolean;
  /** Jump to the finished name (the visitor scrolled or pressed a key): the effects fade quickly. */
  finish(now: number): void;
  setSeam(seam: number): void;
}

export function createEngine(setup: EngineSetup, canvases: EngineCanvases, makeCanvas: MakeCanvas, emit: (event: EngineEvent) => void): Engine {
  const { kind, quality, seed, layout } = setup;
  const { dpr, box } = layout;
  const full = kind === 'full';
  const T = full ? FULL : QUICK;
  let seam = setup.seam;

  // The strokes, found once from the glyph masks (CSS px), scaled to the canvas's pixels.
  const writerFor = (glyphs: InkGlyphs, salt: number): Writer => {
    const strokes = strokesFromMask(glyphs.mask).map((s) => ({
      ...s,
      length: s.length * dpr,
      points: s.points.map((p) => ({ x: p.x * dpr, y: p.y * dpr, r: p.r * dpr })),
    }));
    return createWriter(
      { image: glyphs.image, width: Math.round(box.width * dpr), height: Math.round(box.height * dpr), strokes },
      { quality, seed: seed + salt, makeCanvas },
    );
  };
  const nameWriter = writerFor(setup.name, 1);
  const kanaWriter = writerFor(setup.kana, 2);
  const scratch = [0, 1].map(() => {
    const c = makeCanvas(Math.round(box.width * dpr), Math.round(box.height * dpr));
    return { canvas: c, ctx: c.getContext('2d') as Ctx2D };
  });

  const fx: InkFx = createInkFx({ quality, seed, makeCanvas });
  fx.resize(layout.width, layout.height);
  const lite = quality === 'lite';

  // Schedule the effects (they draw themselves from these times).
  if (full) {
    fx.drop(layout.drop, FULL.drop, layout.bloom);
    fx.splash(layout.drop, FULL.splash, layout.bloom * 0.42);
    fx.sweep(layout.sweep, layout.sweepWidth, FULL.sweep[0], FULL.sweep[1] - FULL.sweep[0], { opacity: 0.86, hold: 30, fade: 380 });
  } else {
    fx.sweep(layout.quickSweep, layout.quickWidth, QUICK.sweep[0], QUICK.sweep[1] - QUICK.sweep[0], { opacity: 0.5, hold: 0, fade: 380 });
  }

  const pace = setup.pace ?? 0;
  let finishedAt: number | null = null;
  let skipped = false;
  /** What the name's canvas shows: the brush's edge in the quick show, or all of it. */
  let shown: number | null = null;
  let dried = false;
  let last = -Infinity;
  let lastName = 0;
  let lastKana = 0;
  let petalClock = 0;
  // For ?debug: frames drawn, the longest gap between them, and the slowest draw (ms).
  let frames = 0;
  let worst = 0;
  let worstAt = 0;
  let drawMs = 0;
  let previousFrame = -1;

  /**
   * Every kind of drawing the show will do, done once now, out of sight, then cleared:
   * the GPU compiles a pipeline the first time it meets each (a 100-200 ms stall each,
   * measured), so this moves those stalls before the show: its clock starts two frames
   * after this (ink.worker.ts), not mid-sweep or as the gold sheen starts.
   */
  function warm() {
    const away = { x: -layout.width, y: -layout.height };
    fx.petals(away, { x: 1, y: 0 }, -100, 1);
    fx.flecks(away, { x: 1, y: 0 }, -100, 1);
    // Each pass draws into a scratch canvas, copied at once into an accumulator: a later
    // clear would otherwise drop the queued drawing before the GPU ever ran it (each
    // fx.draw starts with one). The result goes on screen at 0.003 alpha, unseen, and the
    // show's first frame replaces it.
    const fxW = Math.round(layout.width * layout.fxScale);
    const fxH = Math.round(layout.height * layout.fxScale);
    const pass = makeCanvas(fxW, fxH);
    const passCtx = pass.getContext('2d') as Ctx2D;
    const fxAcc = makeCanvas(fxW, fxH);
    const fxAccCtx = fxAcc.getContext('2d') as Ctx2D;
    for (const t of full ? [100, 450, 700, 900, 1500] : [200, 600]) {
      for (const [look, light] of [[NIGHT, 1], [DAY, 0]] as const) {
        passCtx.setTransform(layout.fxScale, 0, 0, layout.fxScale, 0, 0);
        fx.draw(passCtx, t, look, light);
        fxAccCtx.drawImage(pass, 0, 0);
      }
    }
    const w = Math.round(box.width * dpr);
    const h = Math.round(box.height * dpr);
    const nameAcc = makeCanvas(w, h);
    const nameAccCtx = nameAcc.getContext('2d') as Ctx2D;
    const states = [
      { progress: 0.5, wet: 1, sheen: 0.5, light: 1, split: splitFor() },
      { progress: 1, wet: 0.4, sheen: 0.3, light: 0, split: null },
      { progress: 1, wet: 0, sheen: null, light: 1, split: splitFor() },
    ];
    for (const state of states) {
      nameWriter.draw(scratch[0].ctx, state, GOLD_DAY);
      kanaWriter.draw(scratch[1].ctx, state, GOLD_DAY);
      nameAccCtx.drawImage(scratch[0].canvas, 0, 0);
      nameAccCtx.drawImage(scratch[1].canvas, 0, 0);
    }
    for (const [ctx, source] of [[canvases.fx, fxAcc], [canvases.name, nameAcc]] as const) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 0.003;
      ctx.drawImage(source, 0, 0);
      ctx.globalAlpha = 1;
    }
    // The show's first frame replaces what this left on the name's canvas.
    shown = null;
  }


  /** From the name canvas's pixels to the hero's CSS px (where the effects draw). */
  const toHero = (x: number, y: number): Pt => ({ x: box.left + x / dpr, y: box.top + y / dpr });

  const splitFor = () => ({
    x: (seam * layout.width - box.left) * dpr,
    soft: layout.width * 0.12 * dpr,
    day: GOLD_DAY,
    night: GOLD_NIGHT,
  });
  // The effects use one look: the night's (lantern light on the ink) if any of the scene is night.
  const fxLook = () => (seam >= 1 ? DAY : NIGHT);
  const fxLight = () => (seam >= 1 ? 0 : 1);

  /** Petals scattering from the moving brush (the gold's own flecks are the writer's). */
  function spray(writer: Writer, to: number, now: number) {
    const tip = writer.tip(to);
    if (tip && now - petalClock > (lite ? 120 : 45)) {
      petalClock = now;
      const back = { x: -Math.cos(tip.angle), y: -Math.sin(tip.angle) - 0.4 };
      const len = Math.hypot(back.x, back.y) || 1;
      fx.petals(toHero(tip.x, tip.y), { x: back.x / len, y: back.y / len }, now, lite ? 1 : 2);
    }
  }

  function drawName(now: number) {
    const done = finishedAt !== null;
    const wet = done ? 0 : 1 - span(now, T.dry);
    // The shine runs with the page's wipe (sequence.ts), a little ahead of its edge.
    const revealK = skipped ? 1 : span(now, T.reveal);
    const { from, to, lead } = layout.reveal;
    const sheen = revealK > 0 && revealK < 1
      ? ((from + (to - from) * revealEase(revealK) + lead - box.left) * dpr) / Math.round(box.width * dpr)
      : null;
    const split = splitFor();
    const light = fxLight();
    let nameP = 1;
    let kanaP = 1;
    if (full && !done) {
      nameP = span(now, FULL.name);
      kanaP = span(now, FULL.kana);
      if (nameP > lastName) spray(nameWriter, nameP, now);
      if (kanaP > lastKana) spray(kanaWriter, kanaP, now);
    }
    lastName = nameP;
    lastKana = kanaP;
    const fresh = [
      nameWriter.draw(scratch[0].ctx, { progress: nameP, wet, sheen, light, split }, DAY),
      kanaWriter.draw(scratch[1].ctx, { progress: kanaP, wet, sheen, light, split }, DAY),
    ].some(Boolean);

    const ctx = canvases.name;
    const w = Math.round(box.width * dpr);
    const h = Math.round(box.height * dpr);
    // Quick: the sweep's brush reveals the name as it passes (left of its tip).
    const quick = !full && !done;
    const tip = quick ? fx.sweepTip(now) : null;
    const edge = !quick ? w : tip ? (tip.x - box.left) * dpr : span(now, QUICK.sweep) >= 1 ? w : 0;
    // Nothing new to show: the canvas is left as it stands.
    if (!fresh && shown === edge) return;
    shown = edge;
    ctx.clearRect(0, 0, w, h);
    if (quick) {
      if (edge > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, Math.min(w, edge), h);
        ctx.clip();
        ctx.drawImage(scratch[0].canvas, 0, 0);
        ctx.drawImage(scratch[1].canvas, 0, 0);
        ctx.restore();
      }
    } else {
      ctx.drawImage(scratch[0].canvas, 0, 0);
      ctx.drawImage(scratch[1].canvas, 0, 0);
    }
  }

  // (Last in setup: it uses the helpers above.)
  warm();

  return {
    frame(now) {
      if (now < last + pace) return true;
      last = now;
      const began = performance.now();
      if (previousFrame >= 0 && now - previousFrame > worst) {
        worst = now - previousFrame;
        worstAt = previousFrame;
      }
      previousFrame = now;
      frames++;
      if (full && finishedAt === null) {
        // Petals in the giant sweep's wake.
        const tip = fx.sweepTip(now);
        if (tip && now - petalClock > (lite ? 90 : 30)) {
          petalClock = now;
          fx.petals({ x: tip.x, y: tip.y }, { x: -Math.cos(tip.angle), y: -Math.sin(tip.angle) }, now, lite ? 1 : 3);
        }
      }
      drawName(now);
      canvases.fx.setTransform(layout.fxScale, 0, 0, layout.fxScale, 0, 0);
      fx.draw(canvases.fx, now, fxLook(), fxLight());
      drawMs = Math.max(drawMs, performance.now() - began);
      if (!dried && (finishedAt !== null || now >= T.reveal[0])) {
        dried = true;
        emit({ type: 'dry' });
      }
      if (!dried) return true;
      if (finishedAt === null && now >= T.settle) {
        finishedAt = now;
        fx.fadeAll(now, full ? 600 : 500);
      }
      // The canvas holds the gold right of the wipe's edge until the reveal is over.
      const busy = fx.busy(now) || (!skipped && now < T.reveal[1] + 40);
      if (!busy) emit({ type: 'idle', frames, worst: Math.round(worst), worstAt: Math.round(worstAt), drawMs: Math.round(drawMs * 10) / 10 });
      return busy;
    },
    finish(now) {
      skipped = true;
      if (finishedAt !== null) return;
      finishedAt = now;
      fx.fadeAll(now, 300);
    },
    setSeam(value) {
      seam = value;
    },
  };
}
