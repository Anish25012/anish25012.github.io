/**
 * Keeps the 3D picture smooth on weak graphics by drawing it smaller and stretching it to
 * the same size on screen (a light sharpen follows: see SharpenEffect in post.ts).
 *
 * On built-in graphics nearly all of a frame's cost is per pixel (shading and the post
 * effects), so the size of the picture is the one control that buys speed without taking
 * anything out of the scene. The scaler watches real frame times and only ever acts when
 * they run long: a machine that holds its frame rate at full size never changes at all.
 *
 * It only decides. The stage applies the scale, and only at rest (never during a flight),
 * since changing the size rebuilds the render buffers.
 */

export interface RenderScalerOptions {
  /** The frame time to hold, in ms (60 frames a second). */
  targetMs?: number;
  /** The scales it may choose, largest first. */
  steps?: readonly number[];
  /** How long it measures before each decision (ms). */
  windowMs?: number;
  /** After a change, frames are ignored for this long while the new size settles (ms). */
  settleMs?: number;
  /** Smooth for this long (ms) before it tries one step larger again. */
  calmMs?: number;
  /**
   * The smallest scale used just to reach the target. Below it the picture is visibly
   * soft, so it only goes further when the frame rate is under `floorFps`.
   */
  comfortScale?: number;
  /** The frame rate it will not accept, whatever the scale (frames a second). */
  floorFps?: number;
}

export const RENDER_SCALES = [1, 0.85, 0.72, 0.6, 0.5] as const;

/** A pause this long is a hitch (loading, a tab switch), not the frame rate. */
const HITCH_MS = 120;

export class RenderScaler {
  private readonly targetMs: number;
  private readonly steps: readonly number[];
  private readonly windowMs: number;
  private readonly settleMs: number;
  private readonly calmMs: number;
  private readonly comfortScale: number;
  private readonly floorMs: number;
  private index = 0;
  /** The largest step known to be too slow: it is not tried again until the size changes. */
  private tooSlow = -1;
  private ignoreUntil = 0;
  private windowStart = -1;
  private total = 0;
  private count = 0;
  private calmSince = -1;
  /** The frame time measured just before the last step down, and the step it came from. */
  private before: { mean: number; index: number } | null = null;
  /** The smallest step worth using: below it the frame time did not improve. */
  private floor = Infinity;

  constructor(options: RenderScalerOptions = {}) {
    this.targetMs = options.targetMs ?? 1000 / 60;
    this.steps = options.steps ?? RENDER_SCALES;
    this.windowMs = options.windowMs ?? 900;
    this.settleMs = options.settleMs ?? 350;
    this.calmMs = options.calmMs ?? 12000;
    this.comfortScale = options.comfortScale ?? 0.6;
    this.floorMs = 1000 / (options.floorFps ?? 45);
  }

  get scale(): number {
    return this.steps[this.index];
  }

  /** Start from a remembered scale (a return visit): the nearest step at or below it. */
  start(scale: number): void {
    const at = this.steps.findIndex((s) => s <= scale + 1e-6);
    this.index = at < 0 ? this.steps.length - 1 : at;
    this.clear();
  }

  /** Forget the measurements so far (after loading, a cinematic, a hidden tab). */
  reset(nowMs: number): void {
    this.ignoreUntil = nowMs + this.settleMs;
    // (Whatever was measured before is no longer comparable: another place, another load.)
    this.before = null;
    this.clear();
  }

  /** The picture changed size on screen: what was too slow may not be any more. */
  resized(nowMs: number): void {
    this.tooSlow = -1;
    this.floor = Infinity;
    this.reset(nowMs);
  }

  private clear(): void {
    this.windowStart = -1;
    this.total = 0;
    this.count = 0;
    this.calmSince = -1;
  }

  /**
   * Feed one frame's time. Returns the scale to change to, or null to stay as it is.
   * A change is a suggestion: call `applied` once the stage has made it (it may wait
   * for a rest), or keep feeding frames and it will ask again.
   */
  sample(frameMs: number, nowMs: number): number | null {
    if (nowMs < this.ignoreUntil || frameMs > HITCH_MS || frameMs <= 0) return null;
    if (this.windowStart < 0) this.windowStart = nowMs - frameMs;
    this.total += frameMs;
    this.count++;
    if (nowMs - this.windowStart < this.windowMs || this.count < 8) return null;

    const mean = this.total / this.count;
    this.windowStart = -1;
    this.total = 0;
    this.count = 0;

    const before = this.before;
    this.before = null;
    if (before && before.index < this.index && mean > before.mean * 0.92) {
      // A smaller picture made no real difference: the time is going elsewhere (a slow
      // processor, the page itself). Go back, and don't go below that size again.
      this.floor = before.index;
      return this.steps[before.index];
    }
    if (mean > this.targetMs * 1.12) {
      this.calmSince = -1;
      this.tooSlow = Math.max(this.tooSlow, this.index);
      if (this.index >= Math.min(this.floor, this.steps.length - 1)) return null;
      // Already as small as looks good: smaller still only if it is really struggling.
      const comfortable = this.scale <= this.comfortScale + 1e-6;
      if (comfortable && mean <= this.floorMs * 1.03) return null;
      this.before = { mean, index: this.index };
      // The cost is close to a fixed part plus a part per pixel, so the time saved falls
      // short of the pixels saved: aim a little past the target and measure again.
      const wanted = this.scale * Math.sqrt((this.targetMs * 0.92) / mean);
      let next = this.index + 1;
      while (next < this.steps.length - 1 && this.steps[next] > wanted * 1.06
        && (this.steps[next] > this.comfortScale + 1e-6 || mean > this.floorMs * 1.03)) next++;
      // The steps passed over are taken to be too slow as well: no trial climbs to them.
      this.tooSlow = Math.max(this.tooSlow, next - 1);
      return this.steps[next];
    }
    if (mean <= this.targetMs * 1.04) {
      // Holding the target. After a long calm spell, try one step larger, unless that
      // step has already proved too slow at this size.
      if (this.calmSince < 0) this.calmSince = nowMs;
      const larger = this.index - 1;
      if (larger >= 0 && larger > this.tooSlow && nowMs - this.calmSince >= this.calmMs) return this.steps[larger];
    } else {
      this.calmSince = -1;
    }
    return null;
  }

  /** The stage changed the scale: measure afresh at the new size. */
  applied(scale: number, nowMs: number): void {
    const at = this.steps.indexOf(scale);
    const before = this.before;
    if (at >= 0) this.index = at;
    this.reset(nowMs);
    // (Kept across the reset: the next window is compared with it.)
    this.before = before && at > before.index ? before : null;
  }
}

/** The test switch ?scale=0.6: a fixed render scale (the scaler then leaves it alone). */
export function scaleFromUrl(search: string): number | null {
  const value = Number(new URLSearchParams(search).get('scale'));
  return value >= 0.25 && value <= 1 ? value : null;
}

const KEY = 'aj-render-scale';

/**
 * The scale this device settled on last time, for a picture of about this size, so a
 * return visit starts smooth instead of finding it out again.
 */
export function rememberedScale(width: number, height: number): number | null {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { scale?: unknown; pixels?: unknown } | null;
    if (!saved || typeof saved.scale !== 'number' || typeof saved.pixels !== 'number') return null;
    const ratio = (width * height) / saved.pixels;
    return ratio > 0.8 && ratio < 1.25 && saved.scale >= 0.25 && saved.scale <= 1 ? saved.scale : null;
  } catch {
    return null;
  }
}

export function rememberScale(scale: number, width: number, height: number): void {
  try { localStorage.setItem(KEY, JSON.stringify({ scale, pixels: width * height })); } catch { /* private mode */ }
}
