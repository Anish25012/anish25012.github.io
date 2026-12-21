import { strokeTimeline, type StrokeTiming } from './strokes';
import { seeded, type BrushStroke, type Ctx2D, type InkLook, type InkQuality, type MakeCanvas, type StrokePoint } from './types';

export interface WriterOptions {
  quality: InkQuality;
  seed: number;
  makeCanvas: MakeCanvas;
}

export interface WriterState {
  progress: number;
  wet: number;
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
  return { tip, stamp };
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

/** Keep the reveal between frames. All scratch surfaces come from the host. */
export function createWriter(
  glyphs: { image: CanvasImageSource; width: number; height: number; strokes: BrushStroke[] },
  options: WriterOptions,
): Writer {
  const { image, width, height, strokes } = glyphs;
  const { makeCanvas, seed, quality } = options;
  const timeline = strokeTimeline(strokes);
  const paths = strokes.map((stroke, i) => measure(stroke, timeline[i]));

  function scratch(w = width, h = height): Ctx2D {
    // The canvas union loses the overload for the literal '2d' context.
    return makeCanvas(w, h).getContext('2d') as Ctx2D;
  }
  const mask = scratch();
  let previous = 0;
  let tracks: Ctx2D | undefined;
  let edge: Ctx2D | undefined;
  let glow: Ctx2D | undefined;
  let night: Ctx2D | undefined;

  function stamp(ctx: Ctx2D, from: number, to: number) {
    ctx.beginPath();
    for (const path of paths) path.stamp(ctx, from, to);
    ctx.fill();
  }

  function reveal(progress: number) {
    if (previous === progress) return;
    if (progress === 1) {
      mask.fillRect(0, 0, width, height);
    } else {
      if (progress < previous) {
        mask.clearRect(0, 0, width, height);
        previous = 0;
      }
      if (progress > 0) stamp(mask, previous, progress);
    }
    previous = progress;
  }

  function gloss(ctx: Ctx2D, progress: number, wet: number, look: InkLook) {
    ctx.fillStyle = look.wet;
    const bands = quality === 'full' ? 4 : 2;
    // A short trail measured in writing time fades even during a lift.
    for (let i = bands - 1; i >= 0; i--) {
      ctx.globalAlpha = wet * 0.72 * (1 - i / bands);
      stamp(ctx, progress - (i + 1) * 0.1 / bands, progress - i * 0.1 / bands);
    }
    if (quality === 'full') {
      if (!tracks) {
        tracks = scratch();
        bristles(tracks, strokes, seed);
      }
      ctx.globalAlpha = wet;
      ctx.drawImage(tracks.canvas, 0, 0);
    }
    ctx.globalAlpha = 1;
  }

  function sheen(ctx: Ctx2D, position: number, gold: string) {
    const x = position * width, half = width * 0.06;
    const gradient = ctx.createLinearGradient(x - half, 0, x + half, 0);
    gradient.addColorStop(0, 'transparent');
    gradient.addColorStop(0.42, gold);
    gradient.addColorStop(0.58, gold);
    gradient.addColorStop(1, 'transparent');
    ctx.globalAlpha = 0.64;
    ctx.fillStyle = gradient;
    ctx.fillRect(x - half, 0, half * 2, height);
    ctx.globalAlpha = 1;
    const core = ctx.createLinearGradient(x - half / 5, 0, x + half / 5, 0);
    core.addColorStop(0, 'transparent');
    core.addColorStop(0.5, '#fff6d6');
    core.addColorStop(1, 'transparent');
    ctx.globalAlpha = 0.45;
    ctx.fillStyle = core;
    ctx.fillRect(x - half / 5, 0, half * 0.4, height);
    ctx.globalAlpha = 1;
  }

  function lantern(ctx: Ctx2D, rim: string, light: number, progress: number) {
    edge ??= scratch();
    glow ??= scratch(Math.ceil(width / 8), Math.ceil(height / 8));
    edge.globalCompositeOperation = 'copy';
    edge.drawImage(image, 0, 0);
    if (progress < 1) {
      edge.globalCompositeOperation = 'destination-in';
      edge.drawImage(mask.canvas, 0, 0);
    }
    edge.globalCompositeOperation = 'source-in';
    edge.fillStyle = rim;
    edge.fillRect(0, 0, width, height);

    // Shrink and expand the lit silhouette to spread light behind the letters.
    glow.globalCompositeOperation = 'copy';
    glow.drawImage(edge.canvas, 0, 0, glow.canvas.width, glow.canvas.height);
    ctx.globalCompositeOperation = 'destination-over';
    ctx.globalAlpha = light * 0.2;
    ctx.drawImage(glow.canvas, 0, 0, width, height);

    // Subtract a copy shifted down to retain just the top lip of each stroke.
    edge.globalCompositeOperation = 'destination-out';
    edge.drawImage(edge.canvas, 0, Math.max(1, height / 150));
    ctx.globalCompositeOperation = 'source-atop';
    ctx.globalAlpha = light * 0.85;
    ctx.drawImage(edge.canvas, 0, 0);
    ctx.globalAlpha = 1;
  }

  function paint(ctx: Ctx2D, state: WriterState, look: InkLook) {
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(image, 0, 0);
    if (previous < 1) {
      ctx.globalCompositeOperation = 'destination-in';
      ctx.drawImage(mask.canvas, 0, 0);
    }
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = look.ink;
    ctx.fillRect(0, 0, width, height);
    if (state.wet > 0 || state.sheen !== null) ctx.globalCompositeOperation = 'source-atop';
    if (state.wet > 0) gloss(ctx, previous, state.wet, look);
    if (state.sheen !== null) sheen(ctx, state.sheen, look.gold);
    if (state.light > 0 && look.rim) lantern(ctx, look.rim, state.light, previous);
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
      const split = state.split;
      paint(ctx, state, split?.day ?? look);
      if (split) {
        night ??= scratch();
        night.clearRect(0, 0, width, height);
        paint(night, state, split.night);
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
