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
  draw(ctx: Ctx2D, state: WriterState, look: InkLook): void;
  /** Angle in radians, speed in pixels per unit progress. Null during a lift. */
  tip(progress: number): Tip | null;
  /** Strokes ending in (from, to]. */
  flicks(from: number, to: number): Flick[];
  readonly strokes: BrushStroke[];
  readonly timeline: StrokeTiming[];
}

const clamp = (v: number) => Math.max(0, Math.min(1, v));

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
  /** How far along this stroke the brush is, 0..1 (pressing at 0, lifting at 1). */
  const along = (progress: number) => clamp((progress - timing.start) / (timing.end - timing.start || 1));
  return { tip, stamp, along };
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

/**
 * Paints the name in liquid gold, stroke by stroke: a wet bead of gold leads the brush, the
 * gold swells where it presses and beads where it lifts, bleeds softly while wet and throws
 * a few flecks; as `wet` falls it dries to a matte, grained finish. Keeps the reveal
 * between frames. All scratch surfaces come from the host.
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
  const tint = scratch();
  let previous = 0;
  let tracks: Ctx2D | undefined;
  let edge: Ctx2D | undefined;
  let glow: Ctx2D | undefined;
  let night: Ctx2D | undefined;
  let gleam: Ctx2D | undefined;
  let grain: CanvasPattern | null | undefined;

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
  }

  /** The gold's silhouette so far: the revealed glyphs and the pools around them. */
  function silhouette() {
    shape.globalCompositeOperation = 'copy';
    shape.drawImage(image, 0, 0);
    if (previous < 1) {
      shape.globalCompositeOperation = 'destination-in';
      shape.drawImage(mask.canvas, 0, 0);
    }
    shape.globalCompositeOperation = 'source-over';
    shape.drawImage(puddles.canvas, 0, 0);
  }

  /** The silhouette in one colour, with (if `cut`) a copy shifted down by `cut` taken out: an edge. */
  function tinted(colour: string, cut = 0, source: Ctx2D = shape): Ctx2D {
    tint.globalCompositeOperation = 'copy';
    tint.drawImage(source.canvas, 0, 0);
    tint.globalCompositeOperation = 'source-in';
    tint.fillStyle = colour;
    tint.fillRect(0, 0, width, height);
    if (cut) {
      tint.globalCompositeOperation = 'destination-out';
      tint.drawImage(shape.canvas, 0, cut);
    }
    tint.globalCompositeOperation = 'source-over';
    return tint;
  }

  /**
   * Wet gold: bright and glassy. Drawn on its own layer, then faded by a drying front that
   * runs left to right, as the strokes were laid down: the first letters set first.
   */
  function gloss(ctx: Ctx2D, progress: number, wet: number, look: InkLook) {
    gleam ??= scratch();
    const g = gleam;
    g.globalCompositeOperation = 'copy';
    g.drawImage(shape.canvas, 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = look.wet;
    g.fillRect(0, 0, width, height);
    g.globalCompositeOperation = 'source-atop';
    // A glassy light along the top edges of the liquid.
    g.globalAlpha = 0.9;
    g.drawImage(tinted(look.shine ?? look.wet, lip * 2).canvas, 0, 0);
    wetTrail(g, progress, look);
    g.globalAlpha = 1;
    if (wet < 1) {
      // Wetness at x: 1.6 wet - 0.6 (1 - x / width), so the left dries first.
      const front = g.createLinearGradient(0, 0, width, 0);
      front.addColorStop(0, `rgba(0,0,0,${clamp(1.6 * wet - 0.6)})`);
      front.addColorStop(1, `rgba(0,0,0,${clamp(1.6 * wet)})`);
      g.globalCompositeOperation = 'destination-in';
      g.fillStyle = front;
      g.fillRect(0, 0, width, height);
    }
    g.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 0.92;
    ctx.drawImage(g.canvas, 0, 0);
    ctx.globalAlpha = 1;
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

  /** `haze`: how much of the light spills behind the letters (none once the gold has set). */
  function lantern(ctx: Ctx2D, rim: string, light: number, haze: number) {
    edge ??= scratch();
    glow ??= scratch(Math.ceil(width / 8), Math.ceil(height / 8));
    edge.globalCompositeOperation = 'copy';
    edge.drawImage(shape.canvas, 0, 0);
    edge.globalCompositeOperation = 'source-in';
    edge.fillStyle = rim;
    edge.fillRect(0, 0, width, height);

    // Shrink and expand the lit silhouette to spread light behind the letters. It goes
    // as the gold sets: the reveal's wipe would otherwise show its edge on the scene.
    if (haze > 0) {
      glow.globalCompositeOperation = 'copy';
      glow.drawImage(edge.canvas, 0, 0, glow.canvas.width, glow.canvas.height);
      ctx.globalCompositeOperation = 'destination-over';
      ctx.globalAlpha = light * 0.2 * haze;
      ctx.drawImage(glow.canvas, 0, 0, width, height);
    }

    // Subtract a copy shifted down to retain just the top lip of each stroke.
    edge.globalCompositeOperation = 'destination-out';
    edge.drawImage(edge.canvas, 0, Math.max(1, height / 150));
    ctx.globalCompositeOperation = 'source-atop';
    ctx.globalAlpha = light * 0.6;
    ctx.drawImage(edge.canvas, 0, 0);
    ctx.globalAlpha = 1;
  }

  /**
   * Wet gold bleeds a little into the paper around it: a soft halo under the strokes. It
   * dries away entirely, so by the reveal nothing of the canvas lies outside the letters.
   */
  function bleed(ctx: Ctx2D, wet: number, look: InkLook) {
    if (wet <= 0) return;
    glow ??= scratch(Math.ceil(width / 8), Math.ceil(height / 8));
    glow.globalCompositeOperation = 'copy';
    glow.drawImage(tinted(look.wet).canvas, 0, 0, glow.canvas.width, glow.canvas.height);
    ctx.globalCompositeOperation = 'destination-over';
    ctx.globalAlpha = 0.4 * wet;
    ctx.drawImage(glow.canvas, 0, 0, width, height);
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

  function paint(ctx: Ctx2D, state: WriterState, look: InkLook, brush: { x: number; y: number; r: number; along: number } | null) {
    const wet = clamp(state.wet);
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
    ctx.drawImage(tinted(look.shine ?? look.wet, lip).canvas, 0, 0);
    ctx.globalAlpha = 0.55;
    ctx.drawImage(tinted(look.deep ?? look.ink, -lip).canvas, 0, 0);
    ctx.globalAlpha = 1;
    // The wet gold over it all, drying away.
    if (wet > 0) gloss(ctx, previous, wet, look);
    if (state.sheen !== null) sheen(ctx, state.sheen, look);
    if (state.light > 0 && look.rim) lantern(ctx, look.rim, state.light, wet);
    // Under the gold: its soft bleed and a shadow that holds it off the scene.
    if (full) bleed(ctx, wet, look);
    ctx.globalCompositeOperation = 'destination-over';
    ctx.globalAlpha = 0.6;
    ctx.drawImage(tinted(look.deep ?? look.ink).canvas, 0, lip * 1.5);
    ctx.globalAlpha = 1;
    // The flecks: plain drops of gold, glossy while wet.
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(tinted(wet > 0.5 ? look.wet : look.ink, 0, specks).canvas, 0, 0);
    if (brush && wet > 0) bead(ctx, brush, brush.along, look);
    ctx.globalCompositeOperation = 'source-over';
  }

  function draw(ctx: Ctx2D, state: WriterState, look: InkLook) {
    reveal(clamp(state.progress));
    ctx.save();
    // Porter-Duff operations can clear the rest of a larger destination.
    ctx.beginPath();
    ctx.rect(0, 0, width, height);
    ctx.clip();
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, width, height);
    if (previous > 0) {
      silhouette();
      const brush = previous < 1 ? active(previous) : null;
      const split = state.split;
      paint(ctx, state, split?.day ?? look, brush);
      if (split) {
        night ??= scratch();
        night.clearRect(0, 0, width, height);
        paint(night, state, split.night, brush);
        const half = Math.max(0.5, split.soft / 2);
        const fade = ctx.createLinearGradient(split.x - half, 0, split.x + half, 0);
        fade.addColorStop(0, 'transparent');
        fade.addColorStop(1, '#000');
        // Add complementary premultiplied colours to preserve opacity at the seam.
        night.globalCompositeOperation = 'destination-in';
        night.fillStyle = fade;
        night.fillRect(0, 0, width, height);
        ctx.globalCompositeOperation = 'destination-out';
        ctx.fillStyle = fade;
        ctx.fillRect(0, 0, width, height);
        ctx.globalCompositeOperation = 'lighter';
        ctx.drawImage(night.canvas, 0, 0);
      }
    }
    ctx.restore();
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
