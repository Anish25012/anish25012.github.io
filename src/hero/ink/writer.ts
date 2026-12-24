import { strokeTimeline, type StrokeTiming } from './strokes';
import { seeded, type BrushStroke, type Ctx2D, type InkLook, type InkQuality, type MakeCanvas, type StrokePoint } from './types';

export interface WriterOptions {
  quality: InkQuality;
  seed: number;
  makeCanvas: MakeCanvas;
}

export interface WriterState {
  progress: number;
  /** 1 while the gold is wet and glossy, 0 once it has dried to a matte finish. */
  wet: number;
  /** The shine's centre, 0..1 across the canvas, or null when there is none. */
  sheen: number | null;
  light: number;
  split?: { x: number; soft: number; day: InkLook; night: InkLook } | null;
}

interface Tip extends StrokePoint {
  angle: number;
  speed: number;
  glyph: number;
}

interface Flick {
  x: number;
  y: number;
  dx: number;
  dy: number;
  strength: number;
}

export interface Writer {
  /** Draws the writing as it stands in `state`. False if that is what `ctx` already holds: nothing was drawn. */
  draw(ctx: Ctx2D, state: WriterState, look: InkLook): boolean;
  /** Angle in radians, speed in pixels per unit progress. Null during a lift. */
  tip(progress: number): Tip | null;
  /** Strokes ending in (from, to]. */
  flicks(from: number, to: number): Flick[];
  readonly strokes: BrushStroke[];
  readonly timeline: StrokeTiming[];
}

const clamp = (v: number) => Math.max(0, Math.min(1, v));

/** A box being grown around what a step of the brush touches. */
interface Reach { x0: number; y0: number; x1: number; y1: number }
/** A part of the canvas, in whole pixels. */
interface Patch { x: number; y: number; width: number; height: number }

function grow(box: Reach, x: number, y: number, r: number) {
  if (x - r < box.x0) box.x0 = x - r;
  if (y - r < box.y0) box.y0 = y - r;
  if (x + r > box.x1) box.x1 = x + r;
  if (y + r > box.y1) box.y1 = y + r;
}

// Use arc length for both the reveal and the tip, even on unevenly sampled curves.
function measure(stroke: BrushStroke, timing: StrokeTiming) {
  const { points, glyph } = stroke;
  const lengths = [0];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    total += Math.hypot(b.x - a.x, b.y - a.y);
    lengths.push(total);
  }
  const speed = total / (timing.end - timing.start);
  function position(progress: number) {
    return clamp((progress - timing.start) / (timing.end - timing.start)) * total;
  }
  function segment(d: number) {
    let lo = 1, hi = lengths.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (lengths[mid] < d) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }
  function tip(progress: number): Tip | null {
    if (!points.length || progress < timing.start || progress > timing.end) return null;
    if (!total) return { ...points[0], angle: 0, glyph, speed };
    const d = position(progress);
    let i = segment(d);
    while (lengths[i] === lengths[i - 1]) i++;
    const a = points[i - 1], b = points[i];
    const t = (d - lengths[i - 1]) / (lengths[i] - lengths[i - 1]);
    return {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      r: a.r + (b.r - a.r) * t,
      angle: Math.atan2(b.y - a.y, b.x - a.x),
      glyph, speed,
    };
  }

  function stamp(ctx: Ctx2D, from: number, to: number) {
    if (!points.length || to < timing.start || from >= timing.end) return;
    if (!total) {
      disc(ctx, points[0].x, points[0].y, points[0].r * 1.2);
      return;
    }
    const start = position(from), end = position(to);
    for (let i = segment(start); i < points.length && lengths[i - 1] <= end; i++) {
      const a = points[i - 1], b = points[i];
      const span = lengths[i] - lengths[i - 1];
      if (!span) continue;
      const lo = Math.max(0, (start - lengths[i - 1]) / span);
      const hi = Math.min(1, (end - lengths[i - 1]) / span);
      const spacing = Math.max(0.5, Math.min(a.r, b.r) * 0.5);
      const count = Math.max(1, Math.ceil((hi - lo) * span / spacing));
      for (let j = 0; j <= count; j++) {
        const t = lo + (hi - lo) * j / count;
        disc(ctx, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, (a.r + (b.r - a.r) * t) * 1.2);
      }
    }
  }
  /** Grows `box` to hold all that `stamp(from, to)` marks: its discs lie between the ends of the segments it touches. */
  function reach(box: Reach, from: number, to: number) {
    if (!points.length || to < timing.start || from >= timing.end) return;
    if (!total) {
      grow(box, points[0].x, points[0].y, points[0].r * 1.2);
      return;
    }
    const start = position(from), end = position(to);
    for (let i = segment(start); i < points.length && lengths[i - 1] <= end; i++) {
      grow(box, points[i - 1].x, points[i - 1].y, points[i - 1].r * 1.2);
      grow(box, points[i].x, points[i].y, points[i].r * 1.2);
    }
  }
  /** How far along this stroke the brush is, 0..1 (pressing at 0, lifting at 1). */
  const along = (progress: number) => clamp((progress - timing.start) / (timing.end - timing.start || 1));
  return { tip, stamp, reach, along };
}

/**
 * Where liquid gold collects: a swell where the brush presses down at a stroke's start,
 * a bead where it lifts at the end, and a few flecks thrown off the end. Fixed by the seed.
 */
export interface Pool {
  x: number;
  y: number;
  r: number;
  /** The stroke progress (0..1 over the whole writing) at which it appears. */
  at: number;
  /** A fleck thrown clear of the stroke (drawn as a plain drop of gold, unshaded). */
  fleck?: boolean;
}

export function poolsFor(strokes: BrushStroke[], timeline: StrokeTiming[], seed: number): Pool[] {
  const random = seeded(seed ^ 0x5eed);
  const pools: Pool[] = [];
  strokes.forEach(({ points }, i) => {
    if (!points.length) return;
    const { start, end } = timeline[i];
    const first = points[0], last = points[points.length - 1];
    if (points.length === 1) {
      pools.push({ x: first.x, y: first.y, r: first.r * 1.25, at: start });
      return;
    }
    // The press: a little wider than the stroke where it begins.
    const press = Math.max(first.r, points[Math.min(2, points.length - 1)].r);
    pools.push({ x: first.x, y: first.y, r: press * 1.18, at: start });
    // The lift: the gold runs on a touch past the end and beads there.
    const back = points[Math.max(0, points.length - 4)];
    const len = Math.hypot(last.x - back.x, last.y - back.y) || 1;
    const dx = (last.x - back.x) / len, dy = (last.y - back.y) / len;
    pools.push({ x: last.x + dx * last.r * 0.25, y: last.y + dy * last.r * 0.25, r: last.r * 1.12, at: end });
    // Now and then a fleck or two flies off the lift.
    if (random() < 0.3) {
      const count = 1 + Math.floor(random() * 1.5);
      for (let k = 0; k < count; k++) {
        const angle = Math.atan2(dy, dx) + (random() - 0.5) * 1.1;
        const distance = last.r * (1.9 + random() * 1.8);
        pools.push({
          x: last.x + Math.cos(angle) * distance,
          y: last.y + Math.sin(angle) * distance,
          r: Math.max(1, last.r * (0.28 + random() * 0.2)),
          at: end,
          fleck: true,
        });
      }
    }
  });
  return pools;
}

function disc(ctx: Ctx2D, x: number, y: number, radius: number) {
  ctx.moveTo(x + radius, y);
  ctx.arc(x, y, radius, 0, Math.PI * 2);
}

// Cache fine tracks across the brush width. Their opacity changes as the ink dries.
function bristles(ctx: Ctx2D, strokes: BrushStroke[], seed: number) {
  const random = seeded(seed);
  ctx.strokeStyle = '#fff';
  for (const { points } of strokes) {
    for (let strand = 0; strand < 5; strand++) {
      const offset = ((strand + random()) / 5 - 0.5) * 1.65;
      ctx.globalAlpha = 0.06 + random() * 0.13;
      ctx.lineWidth = 0.35 + random() * 0.45;
      ctx.beginPath();
      points.forEach((p, i) => {
        const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)];
        const k = p.r * offset / (Math.hypot(b.x - a.x, b.y - a.y) || 1);
        const x = p.x - (b.y - a.y) * k, y = p.y + (b.x - a.x) * k;
        if (i) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      });
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}

/** Clear px between the pictures on a sheet, so drawing one of them never reads its neighbour. */
const GUTTER = 2;
/** A look's tints of the silhouette, by their place on its first sheet. */
const LIGHT = 0, SHADE = 1, UNDER = 2, FLECKS = 3, GLASS = 4, WET = 5, RIM = 6;
/** What is made from those tints, by its place on the look's second sheet. */
const GLEAM = 0, EDGE = 1, HALOS = 2;

/**
 * Paints the name in liquid gold, stroke by stroke: a wet bead of gold leads the brush, the
 * gold swells where it presses and beads where it lifts, bleeds softly while wet and throws
 * a few flecks; as `wet` falls it dries to a matte, grained finish. Keeps the reveal
 * between frames. All scratch surfaces come from the host.
 *
 * How it is drawn matters as much as what: every canvas that is drawn to and then read
 * costs the graphics process one pass, and built-in graphics manage only so many a frame
 * (the show first used 36 to 115, and reached the screen 12 to 32 times a second). So the
 * silhouette's tints share one sheet per look and what is made from them a second: each
 * sheet is finished before it is read, and nothing is drawn again that has not changed.
 * That goes for pixels too: while the brush writes, only the part of the canvas near it
 * changes from one frame to the next (the new ink, the wet trail behind it, the bead at
 * its tip), so only that part of every sheet and of the picture is drawn again.
 */
export function createWriter(
  glyphs: { image: CanvasImageSource; width: number; height: number; strokes: BrushStroke[] },
  options: WriterOptions,
): Writer {
  const { image, width, height, strokes } = glyphs;
  const { makeCanvas, seed, quality } = options;
  const timeline = strokeTimeline(strokes);
  const paths = strokes.map((stroke, i) => measure(stroke, timeline[i]));
  const pools = poolsFor(strokes, timeline, seed);
  const full = quality === 'full';
  // Thickness of the light and shade along the strokes' edges, in canvas px: a fraction
  // of a typical stroke's half-width, so thin writing (phones) isn't all edge.
  const radii = strokes.flatMap((s) => s.points.map((p) => p.r)).sort((a, b) => a - b);
  const lip = Math.max(1, Math.round((radii[radii.length >> 1] ?? 4) * 0.3));

  function scratch(w = width, h = height): Ctx2D {
    // The canvas union loses the overload for the literal '2d' context.
    return makeCanvas(w, h).getContext('2d') as Ctx2D;
  }
  const mask = scratch();
  const puddles = scratch();
  const specks = scratch();
  const shape = scratch();
  let previous = 0;
  /** Counts the changes to the ink laid down: what is made from it is remade only when it moves on. */
  let inked = 0;
  let shaped = -1;
  let tracks: Ctx2D | undefined;
  let night: Ctx2D | undefined;
  let grain: CanvasPattern | null | undefined;
  /** The last picture drawn, and where: the same again is left as it stands. */
  let drawn: { ctx: Ctx2D; inked: number; rest: string } | undefined;
  // How far a change to the silhouette reaches in what is made from it: the halos spread
  // it over two of their pixels (an eighth of the size each), the edges' light and shade
  // and the shadow under the gold shift it by up to two lips, and soft edges by a pixel.
  const spread = 16 + 2 * lip + Math.ceil(height / 150) + 4;

  /** Several pictures the size of the canvas side by side on one, as near square as they fit. */
  interface Sheet { ctx: Ctx2D; cols: number }
  function sheet(slots: number): Sheet {
    let cols = 1;
    let best = Infinity;
    for (let c = 1; c <= slots; c++) {
      const size = Math.max(c * (width + GUTTER), Math.ceil(slots / c) * (height + GUTTER));
      if (size < best) {
        best = size;
        cols = c;
      }
    }
    return { ctx: scratch(cols * (width + GUTTER) - GUTTER, Math.ceil(slots / cols) * (height + GUTTER) - GUTTER), cols };
  }
  const place = (s: Sheet, slot: number) => ({ x: (slot % s.cols) * (width + GUTTER), y: Math.floor(slot / s.cols) * (height + GUTTER) });

  /** Draws one of a sheet's pictures (or just `patch` of it): `paint` works as if on a canvas of its own. */
  function on(s: Sheet, slot: number, patch: Patch | null, paint: (c: Ctx2D) => void) {
    const { x, y } = place(s, slot);
    const c = s.ctx;
    c.save();
    c.beginPath();
    if (patch) c.rect(x + patch.x, y + patch.y, patch.width, patch.height);
    else c.rect(x, y, width, height);
    c.clip();
    c.translate(x, y);
    paint(c);
    c.restore();
  }

  /** Draws one of a sheet's pictures onto `ctx`, moved by (dx, dy). */
  function take(ctx: Ctx2D, s: Sheet, slot: number, dx = 0, dy = 0) {
    const { x, y } = place(s, slot);
    ctx.drawImage(s.ctx.canvas, x, y, width, height, dx, dy, width, height);
  }

  /**
   * One look's sheets, and what each was last made from. `behind`: the look was left out
   * of a step of the brush (it showed nowhere near it), so parts of its sheets are out of
   * date: they are made again in full when it is next wanted.
   */
  interface Layers { tints: Sheet; mixes: Sheet; tinted: string; mixed: string; behind: boolean }
  const layers: (Layers | undefined)[] = [];
  // The two soft halos (the wet gold's bleed, the lantern light's haze) are an eighth of
  // the size, and share the last place on the second sheet.
  const smallW = Math.ceil(width / 8);
  const smallH = Math.ceil(height / 8);

  function stamp(ctx: Ctx2D, from: number, to: number) {
    ctx.beginPath();
    for (const path of paths) path.stamp(ctx, from, to);
    ctx.fill();
  }

  function pool(from: number, to: number) {
    for (const [layer, flecks] of [[puddles, false], [specks, true]] as const) {
      layer.beginPath();
      for (const p of pools) if (p.at > from && p.at <= to && !!p.fleck === flecks) disc(layer, p.x, p.y, p.r);
      layer.fill();
    }
  }

  function reveal(progress: number) {
    if (previous === progress) return;
    if (progress < previous) {
      mask.clearRect(0, 0, width, height);
      puddles.clearRect(0, 0, width, height);
      specks.clearRect(0, 0, width, height);
      previous = 0;
    }
    if (progress === 1) mask.fillRect(0, 0, width, height);
    else if (progress > 0) stamp(mask, previous, progress);
    // A pool at the very start belongs to the first touch of the brush.
    pool(previous === 0 ? -1 : previous, progress);
    previous = progress;
    inked++;
  }

  /** The gold's silhouette so far: the revealed glyphs and the pools around them. */
  function silhouette(patch: Patch | null) {
    if (shaped === inked) return;
    shaped = inked;
    shape.save();
    if (patch) {
      shape.beginPath();
      shape.rect(patch.x, patch.y, patch.width, patch.height);
      shape.clip();
    }
    shape.clearRect(0, 0, width, height);
    shape.drawImage(image, 0, 0);
    if (previous < 1) {
      shape.globalCompositeOperation = 'destination-in';
      shape.drawImage(mask.canvas, 0, 0);
    }
    shape.globalCompositeOperation = 'source-over';
    shape.drawImage(puddles.canvas, 0, 0);
    shape.restore();
  }

  /**
   * The part of the canvas that a step of the brush from `from` to `to` changes: the ink
   * it lays, the pools that appear, the wet trail behind it (which reaches 0.07 back, at
   * both ends of the step) and the bead at its tip, before and after, with room for what
   * is made from them. Null if that is no part of the canvas worth the name.
   */
  function stepPatch(from: number, to: number): Patch | null {
    const box: Reach = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    for (const path of paths) path.reach(box, from - 0.07, to);
    for (const p of pools) if (p.at > from && p.at <= to) grow(box, p.x, p.y, p.r);
    for (const at of [from, to]) {
      const brush = active(at);
      // (The bead's glow is 3.2 times the bead, itself up to 1.4 times the brush there.)
      if (brush) grow(box, brush.x, brush.y, brush.r * 1.4 * 3.2);
    }
    if (box.x1 < box.x0) return null;
    const x = Math.max(0, Math.floor(box.x0) - spread);
    const y = Math.max(0, Math.floor(box.y0) - spread);
    const patch = { x, y, width: Math.min(width, Math.ceil(box.x1) + spread) - x, height: Math.min(height, Math.ceil(box.y1) + spread) - y };
    return patch.width > 0 && patch.height > 0 && patch.width * patch.height < 0.7 * width * height ? patch : null;
  }

  /** The silhouette (or `source`) in one colour, with (if `cut`) a copy shifted down by `cut` taken out: an edge. */
  function tint(s: Sheet, slot: number, patch: Patch | null, colour: string, cut = 0, source: Ctx2D = shape) {
    on(s, slot, patch, (c) => {
      c.clearRect(0, 0, width, height);
      c.drawImage(source.canvas, 0, 0);
      c.globalCompositeOperation = 'source-in';
      c.fillStyle = colour;
      c.fillRect(0, 0, width, height);
      if (cut) {
        c.globalCompositeOperation = 'destination-out';
        c.drawImage(shape.canvas, 0, cut);
      }
    });
  }

  /**
   * Wet gold: bright and glassy. Drawn on its own layer, then faded by a drying front that
   * runs left to right, as the strokes were laid down: the first letters set first.
   */
  function gleam(c: Ctx2D, tints: Sheet, progress: number, wet: number, look: InkLook) {
    c.clearRect(0, 0, width, height);
    c.drawImage(shape.canvas, 0, 0);
    c.globalCompositeOperation = 'source-in';
    c.fillStyle = look.wet;
    c.fillRect(0, 0, width, height);
    c.globalCompositeOperation = 'source-atop';
    // A glassy light along the top edges of the liquid.
    c.globalAlpha = 0.9;
    take(c, tints, GLASS);
    wetTrail(c, progress, look);
    c.globalAlpha = 1;
    if (wet < 1) {
      // Wetness at x: 1.6 wet - 0.6 (1 - x / width), so the left dries first.
      const front = c.createLinearGradient(0, 0, width, 0);
      front.addColorStop(0, `rgba(0,0,0,${clamp(1.6 * wet - 0.6)})`);
      front.addColorStop(1, `rgba(0,0,0,${clamp(1.6 * wet)})`);
      c.globalCompositeOperation = 'destination-in';
      c.fillStyle = front;
      c.fillRect(0, 0, width, height);
    }
  }

  /** The freshest gold, just behind the brush, is brightest of all: the ink trail, and the bristles' tracks. */
  function wetTrail(ctx: Ctx2D, progress: number, look: InkLook) {
    if (progress < 1) {
      ctx.fillStyle = look.shine ?? look.wet;
      const bands = full ? 4 : 2;
      for (let i = bands - 1; i >= 0; i--) {
        ctx.globalAlpha = 0.7 * (1 - i / bands);
        stamp(ctx, progress - (i + 1) * 0.07 / bands, progress - i * 0.07 / bands);
      }
    }
    if (full) {
      if (!tracks) {
        tracks = scratch();
        bristles(tracks, strokes, seed);
      }
      ctx.globalAlpha = 0.8;
      ctx.drawImage(tracks.canvas, 0, 0);
    }
    ctx.globalAlpha = 1;
  }

  /**
   * One look's sheets, brought up to date for this frame. The first holds the silhouette's
   * tints: the light and the shade along its edges, the shadow under it, the flecks, and
   * while wet the glassy light and the plain wet gold, and by lantern light its lit rim.
   * The second holds what is made from them: the wet gleam, the rim's top lip, and the
   * two halos. Each is drawn again only if what it is made from has changed.
   */
  function prepare(index: number, look: InkLook, wet: number, light: number, patch: Patch | null): Layers {
    const l = layers[index] ??= { tints: sheet(7), mixes: sheet(3), tinted: '', mixed: '', behind: false };
    if (l.behind) {
      l.behind = false;
      l.tinted = l.mixed = '';
      patch = null;
    }
    const shine = look.shine ?? look.wet;
    const deep = look.deep ?? look.ink;
    const fleck = wet > 0.5 ? look.wet : look.ink;
    const rim = light > 0 ? look.rim : null;
    const tinted = [inked, shine, deep, fleck, wet > 0 ? look.wet : '', rim ?? ''].join();
    if (tinted !== l.tinted) {
      l.tinted = tinted;
      tint(l.tints, LIGHT, patch, shine, lip);
      tint(l.tints, SHADE, patch, deep, -lip);
      tint(l.tints, UNDER, patch, deep);
      tint(l.tints, FLECKS, patch, fleck, 0, specks);
      if (wet > 0) {
        tint(l.tints, GLASS, patch, shine, lip * 2);
        if (full) tint(l.tints, WET, patch, look.wet);
      }
      if (rim) tint(l.tints, RIM, patch, rim);
    }
    const mixed = [tinted, wet > 0 ? `${previous} ${wet}` : ''].join();
    if (mixed !== l.mixed) {
      l.mixed = mixed;
      if (wet > 0) on(l.mixes, GLEAM, patch, (c) => gleam(c, l.tints, previous, wet, look));
      if (rim) {
        on(l.mixes, EDGE, patch, (c) => {
          c.clearRect(0, 0, width, height);
          take(c, l.tints, RIM);
          // Subtract a copy shifted down to retain just the top lip of each stroke.
          c.globalCompositeOperation = 'destination-out';
          take(c, l.tints, RIM, 0, Math.max(1, height / 150));
        });
      }
      // Shrink the wet gold (and the lit silhouette) to spread it softly when it is drawn
      // back at full size: the bleed into the paper, and the light behind the letters.
      const shrink = (c: Ctx2D, tile: number, slot: number) => {
        const from = place(l.tints, slot);
        const x = tile * (smallW + GUTTER);
        c.save();
        c.beginPath();
        if (patch) {
          // The small pixels the patch falls on, and one more all round.
          const kx = smallW / width, ky = smallH / height;
          const x0 = Math.max(0, Math.floor(patch.x * kx) - 1), y0 = Math.max(0, Math.floor(patch.y * ky) - 1);
          c.rect(x + x0, y0, Math.min(smallW, Math.ceil((patch.x + patch.width) * kx) + 1) - x0, Math.min(smallH, Math.ceil((patch.y + patch.height) * ky) + 1) - y0);
        } else {
          c.rect(x, 0, smallW, smallH);
        }
        c.clip();
        c.clearRect(x, 0, smallW, smallH);
        c.drawImage(l.tints.ctx.canvas, from.x, from.y, width, height, x, 0, smallW, smallH);
        c.restore();
      };
      if (wet > 0 && (full || rim)) {
        on(l.mixes, HALOS, null, (c) => {
          if (full) shrink(c, 0, WET);
          if (rim) shrink(c, 1, RIM);
        });
      }
    }
    return l;
  }

  /** One of the two halos, drawn back at full size. */
  function halo(ctx: Ctx2D, l: Layers, tile: number) {
    const { x, y } = place(l.mixes, HALOS);
    ctx.drawImage(l.mixes.ctx.canvas, x + tile * (smallW + GUTTER), y, smallW, smallH, 0, 0, width, height);
  }

  /** Dry gold: a fine grain, like gold paint set on paper. */
  function matte(ctx: Ctx2D, dry: number) {
    if (dry <= 0) return;
    if (grain === undefined) {
      const size = 64;
      const noise = scratch(size, size);
      const random = seeded(seed ^ 0x9a1);
      for (let i = 0; i < size * size * 0.22; i++) {
        noise.fillStyle = random() < 0.5 ? '#000' : '#fff';
        noise.globalAlpha = 0.25 + random() * 0.5;
        noise.fillRect(Math.floor(random() * size), Math.floor(random() * size), 1, 1);
      }
      noise.globalAlpha = 1;
      grain = noise.createPattern(noise.canvas, 'repeat');
    }
    if (!grain) return;
    ctx.globalAlpha = dry * 0.3;
    ctx.fillStyle = grain;
    ctx.fillRect(0, 0, width, height);
    ctx.globalAlpha = 1;
  }

  /** The bright band of light that sweeps across the dried gold (the reveal's shine). */
  function sheen(ctx: Ctx2D, position: number, look: InkLook) {
    const x = position * width, half = Math.max(height * 0.35, width * 0.05);
    const band = ctx.createLinearGradient(x - half, 0, x + half, 0);
    band.addColorStop(0, 'transparent');
    band.addColorStop(0.3, look.gold);
    band.addColorStop(0.5, look.shine ?? '#fff6d6');
    band.addColorStop(0.7, look.gold);
    band.addColorStop(1, 'transparent');
    ctx.globalAlpha = 0.95;
    ctx.fillStyle = band;
    ctx.fillRect(x - half, 0, half * 2, height);
    ctx.globalAlpha = 1;
  }

  /** The bead of liquid gold at the brush's tip: it swells as the brush presses, shrinks as it lifts. */
  function bead(ctx: Ctx2D, at: { x: number; y: number; r: number }, along: number, look: InkLook) {
    const r = at.r * (1.4 - 0.5 * along);
    const shine = look.shine ?? '#fff6d6';
    ctx.globalCompositeOperation = 'source-over';
    const halo = ctx.createRadialGradient(at.x, at.y, r * 0.5, at.x, at.y, r * 3.2);
    halo.addColorStop(0, look.gold);
    halo.addColorStop(1, 'transparent');
    ctx.globalAlpha = 0.45;
    ctx.fillStyle = halo;
    ctx.fillRect(at.x - r * 3.2, at.y - r * 3.2, r * 6.4, r * 6.4);
    ctx.globalAlpha = 1;
    ctx.fillStyle = look.ink;
    ctx.beginPath();
    disc(ctx, at.x, at.y + r * 0.15, r);
    ctx.fill();
    ctx.fillStyle = look.wet;
    ctx.beginPath();
    disc(ctx, at.x, at.y, r);
    ctx.fill();
    ctx.fillStyle = shine;
    ctx.beginPath();
    disc(ctx, at.x - r * 0.32, at.y - r * 0.36, r * 0.34);
    ctx.fill();
  }

  function paint(ctx: Ctx2D, state: WriterState, look: InkLook, l: Layers, wet: number, brush: { x: number; y: number; r: number; along: number } | null) {
    // The gold, matte.
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(shape.canvas, 0, 0);
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = look.ink;
    ctx.fillRect(0, 0, width, height);
    ctx.globalCompositeOperation = 'source-atop';
    if (full) matte(ctx, 1);
    // A soft light along the top edges of the set gold, and shade along the bottom.
    ctx.globalAlpha = 0.3;
    take(ctx, l.tints, LIGHT);
    ctx.globalAlpha = 0.55;
    take(ctx, l.tints, SHADE);
    ctx.globalAlpha = 1;
    // The wet gold over it all, drying away.
    if (wet > 0) {
      ctx.globalAlpha = 0.92;
      take(ctx, l.mixes, GLEAM);
      ctx.globalAlpha = 1;
    }
    if (state.sheen !== null) sheen(ctx, state.sheen, look);
    if (state.light > 0 && look.rim) {
      // Lantern light: it spills behind the letters while the gold is wet (not once it has
      // set: the reveal's wipe would otherwise show its edge on the scene), and catches
      // the top lip of each stroke.
      if (wet > 0) {
        ctx.globalCompositeOperation = 'destination-over';
        ctx.globalAlpha = state.light * 0.2 * wet;
        halo(ctx, l, 1);
      }
      ctx.globalCompositeOperation = 'source-atop';
      ctx.globalAlpha = state.light * 0.6;
      take(ctx, l.mixes, EDGE);
      ctx.globalAlpha = 1;
    }
    // Under the gold: its soft bleed into the paper while wet (it dries away entirely, so
    // by the reveal nothing of the canvas lies outside the letters), and a shadow that
    // holds it off the scene.
    if (full && wet > 0) {
      ctx.globalCompositeOperation = 'destination-over';
      ctx.globalAlpha = 0.4 * wet;
      halo(ctx, l, 0);
      ctx.globalAlpha = 1;
    }
    ctx.globalCompositeOperation = 'destination-over';
    ctx.globalAlpha = 0.6;
    take(ctx, l.tints, UNDER, 0, lip * 1.5);
    ctx.globalAlpha = 1;
    // The flecks: plain drops of gold, glossy while wet.
    ctx.globalCompositeOperation = 'source-over';
    take(ctx, l.tints, FLECKS);
    if (brush && wet > 0) bead(ctx, brush, brush.along, look);
    ctx.globalCompositeOperation = 'source-over';
  }

  function draw(ctx: Ctx2D, state: WriterState, look: InkLook) {
    const before = previous;
    reveal(clamp(state.progress));
    const wet = clamp(state.wet);
    const split = state.split;
    const half = split ? Math.max(0.5, split.soft / 2) : 0;
    // Where the seam lies wholly off the canvas only one look shows, so only that one is
    // painted (the other would be faded out to nothing, or would replace it entirely).
    const first = !split ? look : split.x + half <= 0 ? split.night : split.day;
    const second = split && split.x - half < width && split.x + half > 0 ? split.night : null;
    const rest = JSON.stringify([wet, state.sheen, state.light, first, second, second ? [split!.x, half] : 0]);
    const held = drawn?.ctx === ctx && drawn.rest === rest ? drawn.inked : -1;
    if (held === inked) return false;
    // One step of the brush since the picture this canvas holds, and nothing else changed:
    // only the part of the canvas near the brush is drawn again.
    const patch = held === inked - 1 && before > 0 && previous > before && previous < 1 ? stepPatch(before, previous) : null;
    drawn = { ctx, inked, rest };
    const whole = (c: Ctx2D) => {
      c.save();
      // Porter-Duff operations can clear the rest of a larger destination.
      c.beginPath();
      if (patch) c.rect(patch.x, patch.y, patch.width, patch.height);
      else c.rect(0, 0, width, height);
      c.clip();
      c.globalAlpha = 1;
      c.clearRect(0, 0, width, height);
    };
    whole(ctx);
    if (previous > 0) {
      silhouette(patch);
      const brush = previous < 1 ? active(previous) : null;
      // Across the seam each look shows on its own side only (the day's left of the soft
      // band's end, the night's right of its start): a step of the brush wholly on one
      // side leaves the other look out, which would be faded to nothing there.
      const wantDay = !second || !patch || patch.x < split!.x + half + 2;
      const wantNight = !!second && (!patch || patch.x + patch.width > split!.x - half - 2);
      const leave = (index: number) => {
        if (layers[index]) layers[index].behind = true;
        return null;
      };
      // Both looks' sheets before either is painted: a sheet is not drawn to once it has been read.
      const day = wantDay ? prepare(0, first, wet, state.light, patch) : leave(0);
      const dark = second && wantNight ? prepare(1, second, wet, state.light, patch) : leave(1);
      if (day) paint(ctx, state, first, day, wet, brush);
      if (second && dark) {
        night ??= scratch();
        whole(night);
        paint(night, state, second, dark, wet, brush);
        const fade = ctx.createLinearGradient(split!.x - half, 0, split!.x + half, 0);
        fade.addColorStop(0, 'transparent');
        fade.addColorStop(1, '#000');
        // Add complementary premultiplied colours to preserve opacity at the seam.
        night.globalCompositeOperation = 'destination-in';
        night.fillStyle = fade;
        night.fillRect(0, 0, width, height);
        night.restore();
        if (day) {
          ctx.globalCompositeOperation = 'destination-out';
          ctx.fillStyle = fade;
          ctx.fillRect(0, 0, width, height);
        }
        ctx.globalCompositeOperation = 'lighter';
        ctx.drawImage(night.canvas, 0, 0);
      }
    }
    ctx.restore();
    return true;
  }

  /** The brush on the paper now, with how far along its stroke it is; null during a lift. */
  function active(progress: number) {
    for (const path of paths) {
      const point = path.tip(progress);
      if (point) return { x: point.x, y: point.y, r: point.r, along: path.along(progress) };
    }
    return null;
  }

  function tip(progress: number) {
    for (const path of paths) {
      const point = path.tip(progress);
      if (point) return point;
    }
    return null;
  }

  function flicks(from: number, to: number) {
    const result: Flick[] = [];
    timeline.forEach(({ end }, i) => {
      if (from >= end || to < end) return;
      const point = paths[i].tip(end);
      if (!point || !point.speed) return;
      const { x, y, r } = point;
      // Average the last few pixels so a one-pixel step at a cap can't turn a flick sideways.
      const fromTip = paths[i].tip(Math.max(timeline[i].start, end - Math.min(6, r) / point.speed))!;
      const angle = fromTip.x === x && fromTip.y === y
        ? point.angle : Math.atan2(y - fromTip.y, x - fromTip.x);
      result.push({ x, y, dx: Math.cos(angle), dy: Math.sin(angle), strength: Math.min(1, r / 8) });
    });
    return result;
  }

  return { draw, tip, flicks, strokes, timeline };
}
