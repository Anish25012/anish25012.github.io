import { GATHER_SECONDS, gatherAt, GUST_SECONDS, gustAt, PETAL_EDGE, STORM_SECONDS, stormAt } from '../hero/eggmath';
import { SEAM_WIDTH, seamFor } from '../hero/types';
import { on } from '../site/events';

/**
 * The two scene easter eggs (src/eggs) in recorded mode, where there is no 3D world to
 * play them: a storm of blossom, and at night the fireflies gathering into 灯. Both are
 * drawn on one small 2D canvas over the recording.
 *
 * Every petal and firefly still has a place in the scene, in metres. It moves by the live
 * shaders' own formulas (src/hero/petals.ts, src/world/petals.ts, src/world/fireflies.ts)
 * and is projected through the recording's camera, so its size and the way it moves are the
 * live ones (but for the few changes noted below). The drawing is simpler: one little
 * ready-made picture each.
 *
 * The recording already shows the everyday petals and fireflies, and those cannot be
 * moved. The ones here come on top, and are only there while the effect lasts.
 */

type Theme = 'day' | 'night';
export type Egg = 'hanami' | 'fireflies';
type Vec = [number, number, number];

interface TextRect { left: number; top: number; right: number; bottom: number }

export interface EggsHost {
  /** Where the canvas goes. It lies over everything in there with a z-index below 3. */
  layer: HTMLElement;
  /** No move is playing or waited for. */
  atRest(): boolean;
  /** 0 at the opening, 1 to 5 at the stops. */
  station(): number;
  theme(): Theme;
  reducedMotion(): boolean;
  /** Where the day/night seam is on screen (night is to its right). Without it the whole picture is in `theme`. */
  seam?(): number;
  /** Text that petals and fireflies keep clear of. Measured once, as an effect starts. */
  textRects?(): TextRect[];
}

export interface RecordedEggs {
  /** Ends whatever is playing, now. The next egg can still play. */
  stop(): void;
  /** Something is being drawn. */
  busy(): boolean;
}

export const MAX_PETALS = 150;
/** As many as the live world's lighter tier has. */
export const FIREFLIES = 120;

/** The canvas fades out over this long (ms, recorded.css). */
const FADE_MS = 120;

/** Whether an egg may start now, as in the live version (plus: never during a move). */
export function mayStart(egg: Egg, now: { atRest: boolean; station: number; theme: Theme; reducedMotion: boolean; hidden: boolean }): boolean {
  if (now.reducedMotion || now.hidden || !now.atRest) return false;
  return egg === 'hanami' || (now.station >= 1 && now.theme === 'night');
}

// ---- the recording's camera ---------------------------------------------------------------

/**
 * Where the camera stands at each station and what it looks at: the opening's (LAYOUT in
 * src/hero/scene.ts), then STATIONS in src/world/path.ts. Copied, as those files load
 * Three.js; eggs.test.ts checks the stops' against the original.
 */
export const CAMERAS: readonly { eye: Vec; target: Vec }[] = [
  { eye: [3, 2.3, 20], target: [-6, 6, -100] },
  { eye: [3, 1.8, -50], target: [-3, 3.4, -68] },
  { eye: [-3, 2.6, -88], target: [3, 3.9, -106] },
  { eye: [3, 1.4, -126], target: [-3, 3.8, -144] },
  { eye: [0, 1.8, -160], target: [0, 2.9, -178] },
  { eye: [0, 1.5, -186], target: [0, 4.2, -212] },
];

/** The recordings are twice as wide as high, and shown to cover the window. */
const RECORDED_ASPECT = 2;

export interface View {
  width: number;
  height: number;
  /** A metre, one metre ahead of the camera, is this many pixels. */
  focal: number;
  /** The camera's height over the ground (m). */
  eyeY: number;
  /** The camera's axes in the scene. */
  right: Vec;
  up: Vec;
  ahead: Vec;
}

const dot = (a: Vec, x: number, y: number, z: number) => a[0] * x + a[1] * y + a[2] * z;
const unit = ([x, y, z]: Vec): Vec => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; };

export function viewFrom(station: number, width: number, height: number): View {
  const { eye, target } = CAMERAS[station] ?? CAMERAS[1];
  const ahead = unit([target[0] - eye[0], target[1] - eye[1], target[2] - eye[2]]);
  const right = unit([-ahead[2], 0, ahead[0]]);
  const up: Vec = [
    right[1] * ahead[2] - right[2] * ahead[1],
    right[2] * ahead[0] - right[0] * ahead[2],
    right[0] * ahead[1] - right[1] * ahead[0],
  ];
  // (The height of the whole recorded picture on screen: a wide window crops it.)
  const shown = Math.max(height, width / RECORDED_ASPECT);
  const fov = station === 0 ? 38 : 46;
  return { width, height, focal: shown / 2 / Math.tan((fov * Math.PI) / 360), eyeY: eye[1], right, up, ahead };
}

// ---- small helpers, as in GLSL ------------------------------------------------------------

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const smoothstep = (a: number, b: number, v: number) => { const k = clamp((v - a) / (b - a)); return k * k * (3 - 2 * k); };
const fract = (v: number) => v - Math.floor(v);
const wrap = (v: number, size: number) => v - Math.floor(v / size) * size;

/** 0 on the day side of the seam, 1 on the night side (nightFactor in src/hero/glsl.ts). */
const nightAt = (seam: number, x: number) => smoothstep(seam - SEAM_WIDTH, seam + SEAM_WIDTH, x);

/** 1 over the text areas, falling to 0 over 48 px round them (textCover in src/world/glsl.ts). */
export function textCover(rects: readonly TextRect[], x: number, y: number): number {
  let cover = 0;
  for (const r of rects) {
    const d = Math.max(r.left - x, x - r.right, r.top - y, y - r.bottom);
    cover = Math.max(cover, 1 - smoothstep(0, 48, d));
  }
  return cover;
}

// ---- the petals ---------------------------------------------------------------------------

/** What differs between the gust over the lake and the storm in the grove. */
const LAKE = { size: 0.06, perCubicMetre: 900 / (54 * 15 * 52), wind: [0.35, -0.55, 0.1] as Vec, seconds: GUST_SECONDS };
const GROVE = { size: 0.07, perCubicMetre: 2400 / (56 * 16 * 60), wind: [0.45, -0.5, 0.25] as Vec, seconds: STORM_SECONDS };

/**
 * The scene's clock as an effect begins (s). It matters in the grove: there the storm
 * multiplies all the wind so far, so the longer the live world has been showing, the
 * further its petals are swept. This is about how long it takes to arrive and type.
 */
const CLOCK = 20;

interface Petal {
  /** Where in its slice of the view it starts, 0 to 1 across and up. */
  x: number;
  y: number;
  /** How far ahead of the camera it is (m). */
  z: number;
  /** The slice it wraps inside: half its width, its lowest and highest (m). */
  half: number;
  low: number;
  high: number;
  phase: number;
  speed: number;
  axis: Vec;
  tumble: number;
  variation: number;
  glow: number;
}

export interface Storm {
  view: View;
  lake: boolean;
  seconds: number;
  petals: Petal[];
}

/** What to draw for one petal: a 2D transform (`length` px long, flattened as it tumbles), and how it is lit. */
export interface PetalPose {
  shown: boolean;
  x: number;
  y: number;
  a: number;
  b: number;
  c: number;
  d: number;
  /** The daylight on it, and how strongly it glows at night: 0 to 1 each. */
  light: number;
  glow: number;
}

export function createStorm(station: number, width: number, height: number, random: () => number = Math.random): Storm {
  const view = viewFrom(station, width, height);
  const lake = station === 0;
  const { perCubicMetre, seconds } = lake ? LAKE : GROVE;
  // As dense as the live petals, and as deep as the number allows: the petals left out are
  // the far ones, a few pixels long, which the recording shows anyway.
  const tanX = width / 2 / view.focal;
  const tanY = height / 2 / view.focal;
  /** What the camera sees at a depth, with some room to spare (above, in the grove, for what the swirl turns into view). */
  const slice = (at: number) => ({
    half: 1.1 * tanX * at,
    low: -Math.min(1.1 * tanY * at, view.eyeY + at * Math.max(0, view.ahead[1])),
    high: (lake ? 1.1 : 1.5) * tanY * at,
  });
  const area = (at: number) => { const b = slice(at); return 2 * b.half * (b.high - b.low); };
  // Each wraps inside a slice of its own, just wide enough for its distance from the
  // camera. In one box for all, as live, four in five would be out of view, and with so
  // few to spend the storm would be thin.
  let depth = 0;
  let holds = 0;
  for (let at = 0.5; at <= 50; at += 0.5) {
    const next = holds + area(at + 1) * 0.5 * perCubicMetre;
    if (next > MAX_PETALS) break;
    holds = next;
    depth = at;
  }
  const petals = Array.from({ length: Math.round(holds) }, (): Petal => {
    // (The further off, the more of them in view.)
    let z = random() * depth;
    while (random() > area(z + 1) / area(depth + 1)) z = random() * depth;
    const up = random() * 2 - 1;
    const angle = random() * 2 * Math.PI;
    const r = Math.sqrt(1 - up * up);
    return {
      x: random(), y: random(), z, ...slice(z + 1),
      phase: random() * 2 * Math.PI,
      speed: 0.6 + random() * 0.8,
      axis: [r * Math.cos(angle), r * Math.sin(angle), up],
      tumble: 0.45 + random() * 1.1,
      variation: random(),
      glow: random(),
    };
  });
  return { view, lake, seconds, petals };
}

/** Where the sun is (petalFragmentShader). */
const SUN = unit([0.4, 0.8, 0.3]);

/** Places petal `i`, `s` seconds into the storm. Writes into `out`: nothing is allocated per frame. */
export function poseStorm(storm: Storm, i: number, s: number, out: PetalPose): PetalPose {
  const { view, lake } = storm;
  const p = storm.petals[i];
  const { half, low, high } = p;
  const { right, up, ahead } = view;
  const kind = lake ? LAKE : GROVE;
  const t = CLOCK + s;
  const strength = lake ? gustAt(s) : stormAt(s / STORM_SECONDS);
  const flutter = Math.sin(1.8 * t + p.phase);
  out.shown = false;

  // The wind and the sway, in the scene's own directions. (Not the wind's push towards the
  // camera: a petal keeps to its distance, which its slice is made for.)
  const blown = p.speed * (lake ? s : t * (1 + 2.5 * strength));
  let wx = kind.wind[0] * blown + 0.25 * Math.sin(0.73 * t + p.phase);
  let wy = kind.wind[1] * blown + 0.045 * flutter;
  let wz = 0.22 * Math.cos(0.51 * t + p.phase);
  if (lake) {
    // The gust: a displacement that rises and settles back.
    const st = s * (0.8 + p.speed);
    const push = 0.5 + p.speed;
    wx += strength * (3.2 * push + 1.4 * Math.cos(p.phase * 3 + st * 2.4));
    wy += strength * (1.1 * push + 0.98 * Math.sin(p.phase * 5 + st * 1.9));
    wz += strength * (0.6 * push + 1.4 * Math.sin(p.phase * 3 + st * 2.4));
  }
  // Then as the camera sees them.
  let x = wrap(p.x * 2 * half + dot(right, wx, wy, wz), 2 * half) - half;
  let y = wrap(p.y * (high - low) + dot(up, wx, wy, wz), high - low) + low;
  const z = p.z + dot(ahead, wx - kind.wind[0] * blown, wy - kind.wind[1] * blown, wz);
  let size = strength;
  if (lake) {
    // (Live, these petals were there all along. Here they come with the gust, and stay
    // until it has all but settled.)
    size = Math.min(1, strength * 4);
  } else {
    // The storm turns them round the middle of the view, the nearer to it the further.
    const angle = (1.4 * strength * (0.6 + 0.4 * Math.sin(p.phase * 3))) / (1 + Math.hypot(x, y) * 0.12);
    const c = Math.cos(angle);
    const sn = Math.sin(angle);
    const turned = x * c + y * sn;
    y = y * c - x * sn;
    x = turned;
  }
  // None right in front of the lens, and none under the ground (or the water).
  if (z <= 1.2 || view.eyeY + up[1] * y + ahead[1] * z < 0) return out;
  size *= smoothstep(1.2, 3, Math.hypot(x, y, z));
  const length = (kind.size * size * view.focal) / z;
  if (length < 0.5) return out;
  out.x = view.width / 2 + (x * view.focal) / z;
  out.y = view.height / 2 - (y * view.focal) / z;
  if (out.x < -length || out.x > view.width + length || out.y < -length || out.y > view.height + length) return out;
  out.shown = true;

  // Its tumble: a flat shape turned in space is, on screen, the same shape squeezed.
  const angle = p.phase + p.tumble * t * (lake ? 1 : 1 + strength) + 0.2 * flutter;
  const c = Math.cos(angle);
  const sn = Math.sin(angle);
  const [ax, ay, az] = p.axis;
  const k = 1 - c;
  out.a = length * (c + ax * ax * k);
  out.b = -length * (ax * ay * k + az * sn);
  out.c = -length * (ax * ay * k - az * sn);
  out.d = length * (c + ay * ay * k);
  // The side facing the camera, in the light (petalFragmentShader).
  let nx = ax * az * k + ay * sn;
  let ny = ay * az * k - ax * sn;
  let nz = c + az * az * k;
  if (nz < 0) { nx = -nx; ny = -ny; nz = -nz; }
  const lit = nx * dot(SUN, right[0], right[1], right[2]) + ny * dot(SUN, up[0], up[1], up[2]) - nz * dot(SUN, ahead[0], ahead[1], ahead[2]);
  out.light = clamp((0.65 * Math.max(0, (lit + 0.5) / 1.5) + 0.55 * Math.max(0, -lit)) / 0.65);
  out.glow = p.glow;
  return out;
}

// ---- the fireflies ------------------------------------------------------------------------

/**
 * The 120 points of 灯 that the live world's glyphPoints (src/world/fireflies.ts) picks for
 * as many fireflies, worked out beforehand from the same font file (Zen Old Mincho 700) in
 * the same way: a 96 px drawing of the character, every other pixel, read row by row. So
 * nothing is drawn and read back here. Two letters a point (A to Z, then a to z): the
 * column, then the row, of a 48 x 48 grid.
 */
const LANTERN = 'MHPHNIRIMJQJqJQKpKOLVLZLdLhLlLpLNMgMjMPNiNOOVOiONPUPYPjPNQTQXQhQJRPRVRgRkROSTShSJTPTTTjTKUQUiUJVPViVIWOWgWkWJXPXiXGYNYgYkYIZPZiZGaOahaNbgbjbPcicNdgdkdPeieNfhfMgQghgMhRhghkhOiUihiLjSjWjijMkUkgkkkTlXljlMmWmimKnVnhnJoVobofojoKpgpkpfqjqIrhrGshs';

/** The character's points, centred on (0, 0) in a unit square, y upwards. */
export function lanternPoints(): [number, number][] {
  const at = (i: number) => { const c = LANTERN.charCodeAt(i); return c >= 97 ? c - 71 : c - 65; };
  return Array.from({ length: LANTERN.length / 2 }, (_, i) => [at(i * 2) / 48 - 0.5, 0.5 - at(i * 2 + 1) / 48]);
}

interface Firefly {
  /** Where it drifts about, from the camera: right, up, ahead (m). */
  from: Vec;
  /** Its place in the character. */
  to: Vec;
  phase: number;
}

export interface Swarm {
  view: View;
  flies: Firefly[];
}

export interface FireflyPose {
  x: number;
  y: number;
  /** Across (px). */
  size: number;
  /** Its light, 0 to 1 (0: not to be drawn). */
  light: number;
}

/** The fireflies that will gather into 灯 under (px, py), on a plane 7 m ahead, 2.6 m high. */
export function createSwarm(station: number, width: number, height: number, px: number, py: number, random: () => number = Math.random): Swarm {
  const view = viewFrom(station, width, height);
  const ray = unit([(px - width / 2) / view.focal, (height / 2 - py) / view.focal, 1]);
  const flies = lanternPoints().map(([gx, gy]): Firefly => {
    // Between the trees along the path, at head height, in view or just out of it.
    const z = 8 + random() * 22;
    const x = Math.max(-18, Math.min(18, (random() * 2 - 1) * 1.1 * z * (width / 2 / view.focal)));
    const y = 0.6 + random() * 2.8 - view.eyeY - view.ahead[1] * z;
    return { from: [x, y, z], to: [ray[0] * 7 + gx * 2.6, ray[1] * 7 + gy * 2.6, ray[2] * 7], phase: random() * 2 * Math.PI };
  });
  return { view, flies };
}

/** Places firefly `i`, `s` seconds into the gathering. Writes into `out`. */
export function poseFirefly({ view, flies }: Swarm, i: number, s: number, out: FireflyPose): FireflyPose {
  const { from, to, phase } = flies[i];
  const time = CLOCK + s;
  const t = time * (0.35 + 0.25 * fract(phase * 7.1));
  // Each sets off a little after the others, so the character draws itself.
  const g = smoothstep(0, 1, gatherAt(s) * 1.6 - fract(phase * 3.7) * 0.6);
  const x = from[0] + Math.sin(t + phase) * 1.6;
  const y = from[1] + Math.sin(t * 1.3 + phase * 2) * 0.7;
  const z = from[2] + Math.cos(t * 0.8 + phase) * 1.6;
  const depth = z + (to[2] - z) * g;
  out.x = view.width / 2 + ((x + (to[0] - x) * g) * view.focal) / depth;
  out.y = view.height / 2 - ((y + (to[1] - y) * g) * view.focal) / depth;
  out.size = Math.max(4, Math.min(9, 48 / depth)) * (1 + 0.3 * g);
  const blink = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(time * 2.3 + phase * 5)) ** 3;
  // (It lights up as it sets off and goes out as it gets back: the recording has its own
  // fireflies drifting about, and a second lot must not appear among them all at once.)
  out.light = (blink + (1 - blink) * g) * smoothstep(0, 0.2, g);
  return out;
}

// ---- the little pictures ------------------------------------------------------------------

const linear = (hex: number): Vec => [16, 8, 0].map((shift) => {
  const v = ((hex >> shift) & 255) / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}) as Vec;

/** Light in the scene as a colour on screen, 0 to 1: the live picture's own tone curve (ACES, as in Three.js). */
export function onScreen([r, g, b]: Vec): Vec {
  const curve = (v: number) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081);
  const x = curve((0.59719 * r + 0.35458 * g + 0.04823 * b) / 0.6);
  const y = curve((0.076 * r + 0.90834 * g + 0.01566 * b) / 0.6);
  const z = curve((0.0284 * r + 0.13383 * g + 0.83777 * b) / 0.6);
  return [
    1.60475 * x - 0.53108 * y - 0.07367 * z,
    -0.10208 * x + 1.10813 * y - 0.00605 * z,
    -0.00327 * x - 0.07276 * y + 1.07602 * z,
  ].map((v) => { const c = clamp(v); return c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055; }) as Vec;
}

const css = ([r, g, b]: Vec, alpha = 1) => `rgb(${Math.round(r * 255)} ${Math.round(g * 255)} ${Math.round(b * 255)} / ${alpha.toFixed(3)})`;

const EDGE = linear(0xf7c6d0);
const CENTRE = linear(0xfff0f3);
const AMBER = linear(0xffb45c);

/** A petal's colour, `rim` of the way from its middle to its edge, lit by day or glowing at night (petalFragmentShader). */
export function petalColour(lake: boolean, theme: Theme, rim: number, level: number): Vec {
  const dawn = linear(lake ? 0xffe1c2 : 0xffe8d0);
  const k = smoothstep(0, 1, rim);
  const night = theme === 'night';
  const light = 0.65 * (night ? 0.5 : level);
  const dim = lake ? [0.25, 0.25, 0.25] : [0.5, 0.5, 0.62];
  return onScreen([0, 1, 2].map((i) => {
    // (The live petals vary a little in pink: this is the middle of the range.)
    const base = (CENTRE[i] + (EDGE[i] - CENTRE[i]) * k) * [1, 0.955, 0.98][i];
    const day = base * (0.45 + dawn[i] * light);
    return night ? day * dim[i] + AMBER[i] * 2.5 * (0.4 + 0.6 * level) : day;
  }) as Vec);
}

/** Shades of petal drawn beforehand, for each of day and night. */
const LEVELS = 6;
/** A petal's length in its picture, and the picture's sides (px). */
const PETAL_PX = 24;
const CELL = 28;
const FLY_PX = 18;

function canvasOf(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D | null] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return [canvas, canvas.getContext('2d')];
}

/** Every shade of petal side by side: day in the top row, night below. */
function drawPetals(lake: boolean): HTMLCanvasElement {
  const [canvas, ctx] = canvasOf(CELL * LEVELS, CELL * 2);
  if (!ctx) return canvas;
  (['day', 'night'] as const).forEach((theme, row) => {
    for (let level = 0; level < LEVELS; level++) {
      ctx.setTransform(PETAL_PX, 0, 0, -PETAL_PX, CELL * (level + 0.5), CELL * (row + 0.5));
      const fill = ctx.createRadialGradient(0, 0, 0, 0, 0, 0.5);
      for (const rim of [0, 0.25, 0.5, 0.75, 1]) fill.addColorStop(rim, css(petalColour(lake, theme, rim, level / (LEVELS - 1))));
      ctx.fillStyle = fill;
      ctx.beginPath();
      for (const [x, y] of PETAL_EDGE) ctx.lineTo(x, y);
      for (const [x, y] of [...PETAL_EDGE].reverse()) ctx.lineTo(-x, y);
      ctx.fill();
    }
  });
  return canvas;
}

/** A firefly: a sharp core and a faint halo. Its light becomes colour and strength, so that laid over the dark it looks added to it. */
function drawFirefly(): HTMLCanvasElement {
  const [canvas, ctx] = canvasOf(FLY_PX, FLY_PX);
  if (!ctx) return canvas;
  const half = FLY_PX / 2;
  const fill = ctx.createRadialGradient(half, half, 0, half, half, half);
  for (let i = 0; i <= 12; i++) {
    const d2 = (i / 24) ** 2;
    const light = Math.exp(-d2 * 160) * 3.5 + Math.exp(-d2 * 22) * 0.35;
    const colour = onScreen([light, 0.93 * light, 0.5 * light]);
    const strength = Math.max(...colour, 0.001);
    fill.addColorStop(i / 12, css(colour.map((v) => v / strength) as Vec, i === 12 ? 0 : strength));
  }
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, FLY_PX, FLY_PX);
  return canvas;
}

// ---- playing them -------------------------------------------------------------------------

export function mountRecordedEggs(host: EggsHost): RecordedEggs {
  let canvas: HTMLCanvasElement | null = null;
  let ctx: CanvasRenderingContext2D | null = null;
  /** The next frame asked for; 0 while nothing is on show. */
  let frame = 0;
  let freeing = 0;
  let storm: { of: Storm; start: number; picture: HTMLCanvasElement } | null = null;
  let swarm: { of: Swarm; start: number } | null = null;
  let rects: TextRect[] = [];
  const petalPictures: Partial<Record<'lake' | 'grove', HTMLCanvasElement>> = {};
  let fireflyPicture: HTMLCanvasElement | null = null;
  const petal: PetalPose = { shown: false, x: 0, y: 0, a: 0, b: 0, c: 0, d: 0, light: 0, glow: 0 };
  const fly: FireflyPose = { x: 0, y: 0, size: 0, light: 0 };

  function stop() {
    if (!frame) return;
    cancelAnimationFrame(frame);
    frame = 0;
    storm = swarm = null;
    delete canvas!.dataset.on;
    // (Out of sight, it gives its memory back.)
    freeing = window.setTimeout(() => { canvas!.width = canvas!.height = 0; }, FADE_MS + 30);
  }

  function draw(now: number) {
    const c = ctx!;
    const width = canvas!.width;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, width, canvas!.height);
    const seam = host.seam?.() ?? seamFor(host.theme());
    // (A frame's own time can be a little before the event that started the effect.)
    if (swarm) {
      const s = Math.max(0, now - swarm.start) / 1000;
      if (s >= GATHER_SECONDS) swarm = null;
      else {
        for (let i = 0; i < swarm.of.flies.length; i++) {
          const { x, y, size, light } = poseFirefly(swarm.of, i, s, fly);
          const alpha = light && light * nightAt(seam, x / width) * (1 - textCover(rects, x, y));
          if (alpha < 0.01) continue;
          c.globalAlpha = alpha;
          c.drawImage(fireflyPicture!, x - size / 2, y - size / 2, size, size);
        }
        c.globalAlpha = 1;
      }
    }
    if (storm) {
      const s = Math.max(0, now - storm.start) / 1000;
      if (s >= storm.of.seconds) storm = null;
      else {
        for (let i = 0; i < storm.of.petals.length; i++) {
          const p = poseStorm(storm.of, i, s, petal);
          if (!p.shown || textCover(rects, p.x, p.y) > 0.05 + 0.9 * fract(storm.of.petals[i].variation * 7.31)) continue;
          const night = nightAt(seam, p.x / width) > 0.5;
          const level = Math.round((night ? p.glow : p.light) * (LEVELS - 1));
          c.setTransform(p.a, p.b, p.c, p.d, p.x, p.y);
          const side = CELL / PETAL_PX;
          c.drawImage(storm.picture, level * CELL, night ? CELL : 0, CELL, CELL, -side / 2, -side / 2, side, side);
        }
      }
    }
  }

  function tick(now: number) {
    draw(now);
    if (!storm && !swarm) return stop();
    frame = requestAnimationFrame(tick);
  }

  /** The canvas ready to be drawn on, at one pixel for each of the page's; false where there is none to be had. */
  function open(): boolean {
    if (frame) return true;
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.className = 'recorded__eggs';
      canvas.setAttribute('aria-hidden', 'true');
      ctx = canvas.getContext('2d');
      host.layer.append(canvas);
    }
    if (!ctx) return false;
    window.clearTimeout(freeing);
    canvas.width = innerWidth;
    canvas.height = innerHeight;
    rects = host.station() >= 1 ? host.textRects?.().slice(0, 8) ?? [] : [];
    canvas.dataset.on = '';
    frame = requestAnimationFrame(tick);
    return true;
  }

  const allowed = (egg: Egg) => mayStart(egg, {
    atRest: host.atRest(), station: host.station(), theme: host.theme(), reducedMotion: host.reducedMotion(), hidden: document.hidden,
  });

  on('aj:hanami', () => {
    if (!allowed('hanami') || !open()) return;
    const lake = host.station() === 0;
    const picture = petalPictures[lake ? 'lake' : 'grove'] ??= drawPetals(lake);
    storm = { of: createStorm(host.station(), innerWidth, innerHeight), start: performance.now(), picture };
  });
  on('aj:firefly-gather', ({ x, y }) => {
    // (As live: one gathering at a time.)
    if (swarm || !allowed('fireflies') || !open()) return;
    fireflyPicture ??= drawFirefly();
    swarm = { of: createSwarm(host.station(), innerWidth, innerHeight, x, y), start: performance.now() };
  });
  // (What is drawn is laid out for the window as it was.)
  addEventListener('resize', stop);

  return { stop, busy: () => frame !== 0 };
}
