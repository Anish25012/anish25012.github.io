import { createInkFx, type InkFx } from './fx';
import { strokesFromMask, type GlyphMask } from './strokes';
import { createWriter, type Writer } from './writer';
import { FULL, QUICK, type InkKind } from './timing';
import type { Ctx2D, InkLook, InkQuality, MakeCanvas, Pt } from './types';

export type { InkKind } from './timing';

/**
 * The ink animation's engine: one clock drives the drop, bloom, splash and sweep (fx.ts),
 * the brush writing the name and its katakana (writer.ts), the drying and the gold sheen.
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
}

export interface EngineCanvases {
  name: Ctx2D;
  fx: Ctx2D;
}

/** Messages from the engine to the page. */
export type EngineEvent = { type: 'dry' } | { type: 'idle' };

export const DAY: InkLook = { ink: '#16100d', wet: '#2e2420', rim: null, gold: '#d9ae4a' };
export const NIGHT: InkLook = { ink: '#24150f', wet: '#3d2b22', rim: '#ffcd82', gold: '#ffbe5c' };

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
/** A fixed pseudo-random 0..1 from a number, so the same strokes always fleck the same way. */
const seededFlick = (n: number) => {
  const s = Math.sin(n * 12.9898) * 43758.5453;
  return s - Math.floor(s);
};
const span = (now: number, [a, b]: readonly [number, number]) => clamp01((now - a) / (b - a));
const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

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

  let finishedAt: number | null = null;
  let dried = false;
  let last = -Infinity;
  let lastName = 0;
  let lastKana = 0;
  let petalClock = 0;

  /** From the name canvas's pixels to the hero's CSS px (where the effects draw). */
  const toHero = (x: number, y: number): Pt => ({ x: box.left + x / dpr, y: box.top + y / dpr });

  const splitFor = () => ({
    x: (seam * layout.width - box.left) * dpr,
    soft: layout.width * 0.12 * dpr,
    day: DAY,
    night: NIGHT,
  });
  // The effects use one look: the night's (lantern light on the ink) if any of the scene is night.
  const fxLook = () => (seam >= 1 ? DAY : NIGHT);
  const fxLight = () => (seam >= 1 ? 0 : 1);

  /**
   * Ink flecks off the name's strokes as they end (a few, from the strongest flicks: more
   * look like dirt on the picture), and petals scattering from the moving brush.
   */
  function spray(writer: Writer, from: number, to: number, now: number, flecks: boolean) {
    for (const f of flecks ? writer.flicks(from, to) : []) {
      if (f.strength > 0.45 && seededFlick(f.x + f.y) < (lite ? 0.25 : 0.5)) {
        fx.flecks(toHero(f.x, f.y), { x: f.dx, y: f.dy }, now, f.strength * 0.6);
      }
    }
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
    const sheenK = done ? 1 : span(now, T.sheen);
    const sheen = sheenK > 0 && sheenK < 1 ? -0.2 + 1.4 * easeInOut(sheenK) : null;
    const split = splitFor();
    const light = fxLight();
    let nameP = 1;
    let kanaP = 1;
    if (full && !done) {
      nameP = span(now, FULL.name);
      kanaP = span(now, FULL.kana);
      if (nameP > lastName) spray(nameWriter, lastName, nameP, now, true);
      if (kanaP > lastKana) spray(kanaWriter, lastKana, kanaP, now, false);
    }
    lastName = nameP;
    lastKana = kanaP;
    nameWriter.draw(scratch[0].ctx, { progress: nameP, wet, sheen, light, split }, DAY);
    kanaWriter.draw(scratch[1].ctx, { progress: kanaP, wet, sheen, light, split }, DAY);

    const ctx = canvases.name;
    const w = Math.round(box.width * dpr);
    const h = Math.round(box.height * dpr);
    ctx.clearRect(0, 0, w, h);
    if (!full && !done) {
      // Quick: the sweep's brush reveals the name as it passes (left of its tip).
      const tip = fx.sweepTip(now);
      const k = span(now, QUICK.sweep);
      const edge = tip ? (tip.x - box.left) * dpr : k >= 1 ? w : 0;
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

  return {
    frame(now) {
      if (now < last) return true;
      last = now;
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
      if (!dried && (finishedAt !== null || now >= T.handOver)) {
        dried = true;
        emit({ type: 'dry' });
      }
      if (!dried) return true;
      if (finishedAt === null && now >= T.settle) {
        finishedAt = now;
        fx.fadeAll(now, full ? 900 : 500);
      }
      const busy = fx.busy(now);
      if (!busy) emit({ type: 'idle' });
      return busy;
    },
    finish(now) {
      if (finishedAt !== null) return;
      finishedAt = now;
      fx.fadeAll(now, 300);
    },
    setSeam(value) {
      seam = value;
    },
  };
}
