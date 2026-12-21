/**
 * Shared types for the hero's ink animation (src/hero/ink/). Everything here also runs
 * inside a Web Worker (the animation draws into OffscreenCanvases there, so the page's
 * busy main thread during the first load can't make it stutter): no DOM APIs.
 */

/** Lighter effects for phones and weaker devices. */
export type InkQuality = 'full' | 'lite';

/** Either kind of 2D context: the worker draws into OffscreenCanvases. */
export type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Makes a scratch canvas (for sprites and masks). OffscreenCanvas where it exists. */
export type MakeCanvas = (width: number, height: number) => OffscreenCanvas | HTMLCanvasElement;

export interface Pt {
  x: number;
  y: number;
}

/** A point on a brush stroke's centreline; `r` is half the stroke's width there. */
export interface StrokePoint extends Pt {
  r: number;
}

/** One brush stroke: its centreline in writing direction, its length, and its glyph. */
export interface BrushStroke {
  points: StrokePoint[];
  /** Arc length of the centreline, in px. */
  length: number;
  /** Index of the glyph (letter or kana) it belongs to, in writing order. */
  glyph: number;
}

/**
 * How the ink looks. By day plain black ink; at night the ink catches the lantern
 * light (`rim`) and the gold glows warmer.
 */
export interface InkLook {
  /** The ink, once dry (CSS colour). */
  ink: string;
  /** Wet ink, fresh off the brush: a touch glossier (CSS colour). */
  wet: string;
  /** Night: lantern light caught on the edges of the strokes and droplets; null by day. */
  rim: string | null;
  /** The gold of the sheen that runs along the letters (CSS colour). */
  gold: string;
  /** Liquid gold: the shade under the strokes and along their lower edges (CSS colour). */
  deep?: string;
  /** Liquid gold: the brightest highlight, on wet ink and in the shine (CSS colour). */
  shine?: string;
}

/** A seeded random number generator, 0 <= n < 1. */
export type Rng = () => number;

/** mulberry32: small, fast and good enough for scattering ink. */
export function seeded(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
