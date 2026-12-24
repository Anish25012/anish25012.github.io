import type { Tier } from './types';

/** Keep browser probes separate so the tier decision can run without a DOM. */
export interface DeviceInfo {
  webgl2: boolean;
  /** Prefer the unmasked renderer, then the masked name, then an empty string. */
  renderer: string;
  deviceMemory?: number;
  cores?: number;
  mobile: boolean;
  saveData: boolean;
}

interface NavigatorWithHints extends Navigator {
  deviceMemory?: number;
  userAgentData?: { mobile: boolean };
  connection?: { saveData: boolean };
}

// Privacy settings can block individual hints without disabling WebGL itself.
function probe<T>(read: () => T): T | undefined {
  try {
    return read();
  } catch {
    return undefined;
  }
}

// Firefox exposes the GPU through RENDERER. No capability flag distinguishes
// that from a masked name, and requesting the debug extension itself warns.
function firefox(nav: Navigator | undefined): boolean {
  return /Firefox\//i.test(probe(() => nav?.userAgent) ?? '');
}

export function releaseProbe(gl: WebGL2RenderingContext, nav: Navigator | undefined): void {
  // Chromium needs the context slot back immediately. Firefox warns on explicit
  // loss, so leave only a tiny buffer until collection or worker termination.
  if (!firefox(nav)) {
    probe(() => gl.getExtension('WEBGL_lose_context')?.loseContext());
  } else {
    const canvas = gl.canvas;
    if (canvas.width !== 1) canvas.width = 1;
    if (canvas.height !== 1) canvas.height = 1;
  }
}

export function readRenderer(gl: WebGL2RenderingContext, nav: Navigator | undefined): string {
  const debug = !firefox(nav) && probe(() => gl.getExtension('WEBGL_debug_renderer_info'));
  if (debug) {
    const name = probe(() => gl.getParameter(debug.UNMASKED_RENDERER_WEBGL));
    if (typeof name === 'string' && name) return name;
  }
  const masked = probe(() => gl.getParameter(gl.RENDERER));
  return typeof masked === 'string' ? masked : '';
}

function smallTouchScreen(win: Window): boolean {
  if (!win.matchMedia('(pointer: coarse)').matches) return false;
  // Use the shorter edge so rotating a tablet doesn't change its tier.
  const width = win.screen?.width || win.innerWidth;
  const height = win.screen?.height || win.innerHeight;
  const shortEdge = Math.min(width, height);
  return shortEdge > 0 && shortEdge <= 1024;
}

/** The hero's WebGL context attributes: the scene's renderer is handed this same context. */
export const HERO_GL_ATTRIBUTES: WebGLContextAttributes = {
  alpha: false,
  depth: true,
  stencil: false,
  antialias: false,
  premultipliedAlpha: true,
  preserveDrawingBuffer: false,
  powerPreference: 'high-performance',
  failIfMajorPerformanceCaveat: false,
};

/**
 * Reads what the tier choice needs. Pass the hero's own context (opened with
 * HERO_GL_ATTRIBUTES) to read the GPU from it: a throwaway context costs ~140 ms to
 * create on the first load, before anything paints. Without one, a throwaway is made.
 */
export function readDeviceInfo(win: Window = globalThis.window, context?: WebGL2RenderingContext | null): DeviceInfo {
  const nav: NavigatorWithHints | undefined = probe(() => win.navigator);
  const gl = context !== undefined ? context : probe(() => win.document.createElement('canvas').getContext('webgl2'));
  const renderer = gl ? readRenderer(gl, nav) : '';
  if (gl && context === undefined) releaseProbe(gl, nav);

  return {
    webgl2: !!gl,
    renderer,
    deviceMemory: probe(() => nav?.deviceMemory),
    cores: probe(() => nav?.hardwareConcurrency),
    mobile: !!probe(() => nav?.userAgentData?.mobile)
      || /android|iphone|ipad|ipod|mobile|tablet/i.test(probe(() => nav?.userAgent) ?? '')
      || !!probe(() => smallTouchScreen(win)),
    saveData: !!probe(() => nav?.connection?.saveData),
  };
}

function isTier(value: unknown): value is Tier {
  return value === 'full' || value === 'lite' || value === 'fallback' || value === 'recorded';
}

/** Allow real-device comparisons before applying the automatic limits. */
export function chooseTier(info: DeviceInfo, override?: Tier | null): Tier {
  if (isTier(override)) return override;
  if (!info.webgl2 || info.saveData) return 'fallback';
  if (/swiftshader|llvmpipe|softpipe|software|microsoft basic render/i.test(info.renderer)) {
    return 'fallback';
  }
  if (info.mobile) return 'lite';
  if (info.deviceMemory !== undefined && info.deviceMemory <= 4) return 'lite';
  if (info.cores !== undefined && info.cores <= 4) return 'lite';
  if (/intel|uhd graphics|iris|mali|adreno|powervr|videocore/i.test(info.renderer)) return 'lite';
  return 'full';
}

/**
 * Whether recorded mode is chosen automatically (prefersRecorded, below): on, now that every
 * stop and every move between them is recorded. ?quality=lite still gives the live version.
 */
export const RECORDED_AUTO = true;

/** Set by the live stage when the lighter version ran out of ways to keep up (stage.ts). */
export const STRUGGLED_KEY = 'aj-live-struggled';

/**
 * Recorded mode (src/recorded/) suits a desktop whose graphics cannot draw the live scene
 * smoothly: built-in graphics by name, or any card whose measured frame times ran long
 * on an earlier visit. Phones, reduced motion and data saver keep what they have.
 */
export function prefersRecorded(
  info: DeviceInfo,
  screen: { width: number; height: number; reducedMotion: boolean },
  struggled = false,
): boolean {
  if (!info.webgl2 || info.saveData || info.mobile || screen.reducedMotion) return false;
  if (screen.width <= 700 || screen.width < screen.height) return false;
  if (/swiftshader|llvmpipe|softpipe|software|microsoft basic render/i.test(info.renderer)) return false;
  return struggled || /intel|uhd graphics|iris|radeon\(tm\) graphics|vega \d/i.test(info.renderer);
}

/**
 * The test switch: ?quality=full | lite | recorded | static (static is the plain page with
 * no 3D; recorded plays recordings of the scene, see src/recorded/).
 * The older ?tier=full | lite | fallback still works. Anything unrecognised is ignored so
 * the automatic choice still applies.
 */
/**
 * ?quality=live: the automatic choice as ever, but among the live versions only, never the
 * recordings. (For comparing the two on one machine, and for the tests of the live version.)
 */
export function liveOnly(search: string): boolean {
  return new URLSearchParams(search).get('quality') === 'live';
}

export function tierFromUrl(search: string): Tier | null {
  const params = new URLSearchParams(search);
  const quality = params.get('quality');
  if (quality === 'static') return 'fallback';
  if (quality === 'full' || quality === 'lite' || quality === 'recorded') return quality;
  const tier = params.get('tier');
  return isTier(tier) ? tier : null;
}

/** Controls for balancing scene detail against the cost of each frame. */
export interface TierSettings {
  /** Cap on devicePixelRatio. */
  maxPixelRatio: number;
  shadows: boolean;
  /** Water reflection render-target size as a fraction of the canvas. */
  reflectionScale: number;
  volumetricFog: boolean;
  bloom: boolean;
  petals: number;
  /**
   * Start the 3D only once the name's ink show has finished. Building the scene keeps a
   * weak graphics card busy for seconds (shaders, textures), and the show stutters badly
   * if the two overlap; the stills are on screen meanwhile.
   */
  afterInk: boolean;
  /**
   * Download the lighter copies of the models (public/hero/models/lite, made by
   * scripts/lite-models.mjs: half-size textures, fewer triangles in the solid parts).
   * The lite tier draws at a reduced resolution, where the difference cannot be seen.
   */
  lightModels: boolean;
}

/** The models that have a lighter copy (kept in step with the files by quality.test.ts). */
export const LIGHT_MODELS: readonly string[] = Object.freeze([
  'island_tree_02', 'jacaranda_tree', 'modular_wooden_pier', 'mountainside', 'rock_moss_set_01', 'wooden_lantern_01',
]);

/** Where a model is downloaded from, for these settings. */
export function modelUrl(id: string, settings: Pick<TierSettings, 'lightModels'>, base = '/hero/models') {
  return `${base}/${settings.lightModels && LIGHT_MODELS.includes(id) ? 'lite/' : ''}${id}.glb`;
}

/** Share immutable presets across both lighting states. Fallback uses still images. */
export const TIER_SETTINGS: Readonly<Record<'full' | 'lite', TierSettings>> = Object.freeze({
  full: Object.freeze({
    maxPixelRatio: 1.5,
    shadows: true,
    reflectionScale: 0.5,
    volumetricFog: true,
    bloom: true,
    petals: 900,
    afterInk: false,
    lightModels: false,
  }),
  lite: Object.freeze({
    maxPixelRatio: 1,
    shadows: false,
    reflectionScale: 0.25,
    volumetricFog: false,
    bloom: true,
    petals: 300,
    afterInk: true,
    lightModels: true,
  }),
});

/** The caller owns the tier transition and any required scene changes. */
export type GovernorVerdict = 'ok' | 'downgrade';

const CAPACITY = 240;

/** Require sustained slow frames so start-up work and isolated pauses don't lower quality. */
export class FrameGovernor {
  private readonly budgetMs: number;
  private readonly windowMs: number;
  private readonly warmupMs: number;
  private readonly times = new Float64Array(CAPACITY);
  private readonly durations = new Float64Array(CAPACITY);
  private warmupUntil?: number;
  private head = 0;
  private count = 0;
  private total = 0;

  constructor({ budgetMs = 20, windowMs = 2000, warmupMs = 1500 } = {}) {
    this.budgetMs = budgetMs;
    this.windowMs = windowMs;
    this.warmupMs = warmupMs;
  }

  /** Give a freshly configured scene time to settle before measuring it. */
  reset(nowMs: number): void {
    this.warmupUntil = nowMs + this.warmupMs;
    this.head = 0;
    this.count = 0;
    this.total = 0;
  }

  private dropOldest(): void {
    this.total -= this.durations[this.head];
    this.head = (this.head + 1) % CAPACITY;
    this.count--;
  }

  /** Use timestamps for coverage so uneven frame intervals still fill the window. */
  sample(frameMs: number, nowMs: number): GovernorVerdict {
    this.warmupUntil ??= nowMs + this.warmupMs;
    if (nowMs < this.warmupUntil || frameMs > 250) return 'ok';

    if (this.count === CAPACITY) this.dropOldest();
    const tail = (this.head + this.count) % CAPACITY;
    this.times[tail] = nowMs;
    this.durations[tail] = frameMs;
    this.count++;
    this.total += frameMs;

    // Keep the last sample at or before the boundary, even when no frame lands on it.
    const boundary = nowMs - this.windowMs;
    while (this.count > 1 && this.times[(this.head + 1) % CAPACITY] <= boundary) {
      this.dropOldest();
    }
    if (this.times[this.head] <= boundary && this.total / this.count > this.budgetMs) {
      this.reset(nowMs);
      return 'downgrade';
    }
    return 'ok';
  }
}
