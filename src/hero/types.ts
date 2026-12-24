import type { IUniform, Vector2 } from 'three';

/**
 * The hero is one scene with two lighting states. `split` shows day on the
 * left and night on the right; `day` and `night` fill the whole screen.
 */
export type Mode = 'split' | 'day' | 'night';

/** Rendering quality, chosen at start-up and lowered if frames run long. */
/** `recorded` plays recordings of the full-quality scene instead of drawing it (src/recorded/). */
export type Tier = 'full' | 'lite' | 'fallback' | 'recorded';

/**
 * Half-width of the soft seam, as a fraction of the canvas width.
 * Night is to the RIGHT of the seam.
 */
export const SEAM_WIDTH = 0.06;

/**
 * Seam position (0..1 of the canvas width) that shows each mode.
 * Day pushes the seam past the right edge; night pushes it past the left.
 */
export function seamFor(mode: Mode): number {
  if (mode === 'day') return 1 + SEAM_WIDTH;
  if (mode === 'night') return -SEAM_WIDTH;
  return 0.5;
}

/**
 * Uniforms shared by every shader in the hero, so that all of them agree on
 * where the seam is. Pass this same object into each material; never copy it.
 */
export interface SharedUniforms {
  [name: string]: IUniform;
  /** Seam x position, 0..1 of the canvas width. See seamFor(). */
  uSeam: IUniform<number>;
  /** Seam half-width, 0..1 of the canvas width. */
  uSeamWidth: IUniform<number>;
  /** Size in pixels of the target being drawn (canvas or render target). */
  uResolution: IUniform<Vector2>;
  /** Seconds since start. Frozen when reduced motion is on. */
  uTime: IUniform<number>;
}

/**
 * The seam position on its own, as a plain object, so the page can drive it before
 * (or without) the 3D code loading. createSharedUniforms() in uniforms.ts wraps it.
 */
export function createSeamUniform(mode: Mode = 'split'): IUniform<number> {
  return { value: seamFor(mode) };
}

/** Thrown by the hero scene when the device turned out to need the stills: not an error. */
export const STILLS = new Error('This device shows the still images.');
