import type { BrushStroke, Pt, StrokePoint } from './types';

export interface GlyphMask {
  /** One alpha per pixel, or interleaved data with stride 4 and offset 3 for RGBA. */
  alpha: ArrayLike<number>;
  stride?: number;
  offset?: number;
  width: number;
  height: number;
  glyphs: { x0: number; y0: number; x1: number; y1: number }[];
}

export interface StrokeTiming {
  start: number;
  end: number;
}

const distance = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

function lengthOf(points: Pt[]) {
  let length = 0;
  for (let i = 1; i < points.length; i++) length += distance(points[i - 1], points[i]);
  return length;
}

// A blank border lets all neighbourhood operations include ink touching the frame.
function readMask(mask: GlyphMask, threshold: number, pitch: number) {
  const { alpha, stride = 1, offset = 0, width, height } = mask;
  const pixels = new Uint8Array(pitch * (height + 2));
  let src = offset;
  for (let y = 1; y <= height; y++) {
    for (let i = y * pitch + 1, end = i + width; i < end; i++, src += stride) {
      if (alpha[src] >= threshold) pixels[i] = 1;
    }
  }
  return pixels;
}

// Flood each island once. Keep its pixel list for thinning and checking coverage.
function islands(pixels: Uint8Array, steps: number[]) {
  const groups: number[][] = [];
  for (let i = 0; i < pixels.length; i++) {
    if (pixels[i] !== 1) continue;
    const group = [i];
    pixels[i] = 2;
    for (let j = 0; j < group.length; j++) {
      for (const step of steps) {
        const n = group[j] + step;
        if (pixels[n] === 1) {
          pixels[n] = 2;
          group.push(n);
        }
      }
    }
    if (group.length >= 12) groups.push(group);
    else for (const p of group) pixels[p] = 0;
  }
  for (const group of groups) for (const p of group) pixels[p] = 1;
  return groups;
}

// Two chamfer passes measure the distance to paper before thinning removes any ink.
function radii(pixels: Uint8Array, w: number) {
  const r = new Float32Array(pixels.length);
  for (let i = w; i < pixels.length - w; i++) {
    if (pixels[i]) r[i] = Math.min(r[i - 1] + 1, r[i - w] + 1,
      Math.min(r[i - w - 1], r[i - w + 1]) + Math.SQRT2);
  }
  for (let i = pixels.length - w - 1; i >= w; i--) {
    if (pixels[i]) r[i] = Math.min(r[i], r[i + 1] + 1, r[i + w] + 1,
      Math.min(r[i + w - 1], r[i + w + 1]) + Math.SQRT2);
  }
  return r;
}

// Tabulate Zhang-Suen's two deletion rules for the eight neighbours clockwise from north.
const deletions = Uint8Array.from({ length: 256 }, (_, bits) => {
  let neighbours = 0;
  let runs = 0;
  for (let i = 0; i < 8; i++) {
    if (bits & (1 << i)) {
      neighbours++;
      if (!(bits & (1 << ((i + 1) % 8)))) runs++;
    }
  }
  if (neighbours < 2 || neighbours > 6 || runs !== 1) return 0;
  const n = bits & 1, e = bits & 4, s = bits & 16, w = bits & 64;
  return (e && s && (n || w) ? 0 : 1) | (n && w && (e || s) ? 0 : 2);
});

function thin(group: number[], pixels: Uint8Array, w: number) {
  const live = group.slice();
  const remove: number[] = [];
  let changed: boolean;
  do {
    changed = false;
    for (let pass = 1; pass <= 2; pass++) {
      let count = 0;
      for (let j = 0; j < live.length; j++) {
        const i = live[j];
        const bits = pixels[i - w] | pixels[i - w + 1] << 1 | pixels[i + 1] << 2 |
          pixels[i + w + 1] << 3 | pixels[i + w] << 4 | pixels[i + w - 1] << 5 |
          pixels[i - 1] << 6 | pixels[i - w - 1] << 7;
        if (deletions[bits] & pass) remove.push(i);
        else live[count++] = i;
      }
      // Simultaneous removal keeps a stroke connected.
      if (remove.length) changed = true;
      for (const i of remove) pixels[i] = 0;
      remove.length = 0;
      live.length = count;
    }
  } while (changed);
  return live;
}

function trace(live: number[], pixels: Uint8Array, steps: number[]) {
  const edges = new Map<number, number[]>();
  const nodes = new Set<number>();
  for (const p of live) {
    const adjacent: number[] = [];
    for (let d = 0; d < 8; d++) {
      if (!pixels[p + steps[d]]) continue;
      // A diagonal shortcut round a square corner would create a false junction.
      if (d % 2 && (pixels[p + steps[d - 1]] || pixels[p + steps[(d + 1) % 8]])) continue;
      adjacent.push(p + steps[d]);
    }
    edges.set(p, adjacent);
    if (adjacent.length !== 2) nodes.add(p);
  }
  const paths: number[][] = [];
  function walk(start: number) {
    const outgoing = edges.get(start)!;
    while (outgoing.length) {
      const path = [start];
      let p = start;
      do {
        const next = edges.get(p)!.pop()!;
        const back = edges.get(next)!;
        back.splice(back.indexOf(p), 1);
        path.push(next);
        p = next;
      } while (!nodes.has(p) && p !== start);
      paths.push(path);
    }
  }
  for (const p of nodes) walk(p);
  for (const p of live) walk(p); // Remaining edges are closed loops.
  return paths;
}

function joinBranches(paths: StrokePoint[][]) {
  const junctions = new Map<StrokePoint, StrokePoint[][]>();
  for (const path of paths) {
    for (const end of [path[0], path[path.length - 1]]) {
      if (!junctions.has(end)) junctions.set(end, []);
      junctions.get(end)!.push(path);
    }
  }
  const kept = new Set(paths);
  for (const path of paths) {
    const a = path[0], b = path[path.length - 1];
    const root = junctions.get(a)!.length === 1 ? b : junctions.get(b)!.length === 1 ? a : null;
    if (root && junctions.get(root)!.length > 2 && lengthOf(path) < root.r * 1.5) kept.delete(path);
  }

  // Look several pixels down each arm so pixel stair steps don't decide the pairing.
  for (const [root, arms] of junctions) {
    if (arms.length < 3) continue;
    const candidates = arms.filter(path => kept.has(path) && path[0] !== path[path.length - 1]);
    while (candidates.length >= 2) {
      const dirs = candidates.map(path => {
        if (path[0] !== root) path.reverse();
        const p = path[Math.min(path.length - 1, Math.max(4, Math.round(root.r)))];
        const d = distance(root, p);
        return { x: (p.x - root.x) / d, y: (p.y - root.y) / d };
      });
      let best = -Math.cos(35 * Math.PI / 180);
      let first = -1, second = -1;
      for (let i = 0; i < dirs.length; i++) {
        for (let j = i + 1; j < dirs.length; j++) {
          const dot = dirs[i].x * dirs[j].x + dirs[i].y * dirs[j].y;
          if (dot < best) {
            best = dot;
            first = i;
            second = j;
          }
        }
      }
      if (first < 0) break;
      const b = candidates.splice(second, 1)[0];
      const a = candidates.splice(first, 1)[0];
      const merged = a.reverse().concat(b.slice(1));
      kept.delete(a);
      kept.delete(b);
      kept.add(merged);
      for (const arm of [a, b]) {
        const far = junctions.get(arm === a ? a[0] : b[b.length - 1])!;
        far[far.indexOf(arm)] = merged;
      }
    }
  }
  return [...kept];
}

function simplify(path: StrokePoint[], sample: (x: number, y: number) => StrokePoint) {
  const result = [path[0]];
  for (let i = 1; i < path.length - 1; i++) {
    const a = path[i - 1], b = path[i], c = path[i + 1];
    if (distance(result[result.length - 1], b) < Math.min(2.7, b.r)) continue;
    result.push(sample((a.x + 2 * b.x + c.x) / 4, (a.y + 2 * b.y + c.y) / 4));
  }
  if (path.length > 1) result.push(path[path.length - 1]);
  return result;
}

// Thinning can cut off square caps or swallow a short serif. Fit the missing ink
// into the nearest stroke so these details don't get a separate pen lift.
function cover(group: number[], paths: StrokePoint[][], w: number, r: Float32Array,
  covered: Uint8Array, sample: (x: number, y: number) => StrokePoint) {
  function mark(p: StrokePoint) {
    const radius = p.r * 1.2;
    for (let y = Math.ceil(p.y - radius); y <= p.y + radius; y++) {
      const dx = Math.sqrt(Math.max(0, radius ** 2 - (y - p.y) ** 2));
      const row = (y + 1) * w + 1;
      const left = Math.max(0, Math.ceil(p.x - dx));
      const right = Math.min(w - 3, Math.floor(p.x + dx));
      if (row > 0 && row < covered.length) covered.fill(1, row + left, row + right + 1);
    }
  }
  for (const i of group) covered[i] = 0;
  for (const path of paths) for (const p of path) mark(p);
  // Repair exposed corners first. A stamp there often covers several edge pixels.
  const missed = group.filter(i => !covered[i]);
  const corner = (i: number) => (!r[i - 1] || !r[i + 1]) && (!r[i - w] || !r[i + w]);
  missed.sort((a, b) => Number(corner(b)) - Number(corner(a)));
  for (const i of missed) {
    if (covered[i]) continue;
    const x = i % w - 1, y = Math.floor(i / w) - 1;
    let path = paths[0], at = 0, best = Infinity;
    for (const line of paths) {
      for (let j = 0; j < line.length; j++) {
        const d = (line[j].x - x) ** 2 + (line[j].y - y) ** 2;
        if (d < best) {
          best = d;
          path = line;
          at = j;
        }
      }
    }
    // Move in from the edge as far as one disc can still reach.
    const a = path[at];
    let p = sample(x, y);
    while (true) {
      let next = p;
      for (let py = p.y - 1; py <= p.y + 1; py++) {
        for (let px = p.x - 1; px <= p.x + 1; px++) {
          const radius = r[(py + 1) * w + px + 1];
          if (!radius || (px - x) ** 2 + (py - y) ** 2 > (radius * 1.2) ** 2) continue;
          const d = (px - a.x) ** 2 + (py - a.y) ** 2;
          if (radius > next.r || (radius === next.r && d < best)) {
            next = sample(px, py);
            best = d;
          }
        }
      }
      if (next === p) break;
      p = next;
    }
    const before = path[at - 1], after = path[at + 1];
    if (!after || (before && distance(before, p) > distance(after, p))) at++;
    if (path.length > 2 && path[0] === path[path.length - 1]) {
      at = Math.max(1, Math.min(path.length - 1, at));
    }
    path.splice(at, 0, p);
    mark(p);
  }
}

function orient(path: StrokePoint[], loop: boolean) {
  const a = path[0], b = path[path.length - 1];
  if (!loop) {
    const vertical = Math.abs(a.y - b.y) > Math.abs(a.x - b.x);
    if (vertical ? a.y > b.y : a.x > b.x) path.reverse();
    return path;
  }
  path.pop();
  let area = 0;
  for (let i = 0; i < path.length; i++) {
    const p = path[i], q = path[(i + 1) % path.length];
    area += p.x * q.y - p.y * q.x;
  }
  if (area > 0) path.reverse(); // Canvas y increases downwards.
  let top = 0;
  for (let i = 1; i < path.length; i++) if (path[i].y < path[top].y) top = i;
  return path.slice(top).concat(path.slice(0, top + 1));
}

function glyphFor(points: StrokePoint[], boxes: GlyphMask['glyphs']) {
  let winner = 0, most = 0;
  boxes.forEach(({ x0, y0, x1, y1 }, index) => {
    let count = 0;
    for (const p of points) if (p.x >= x0 && p.x < x1 && p.y >= y0 && p.y < y1) count++;
    if (count > most) {
      most = count;
      winner = index;
    }
  });
  return winner;
}

/** Trace the ink once, then arrange strokes in the caller's glyph order. */
export function strokesFromMask(mask: GlyphMask, options: { threshold?: number } = {}): BrushStroke[] {
  const { width, height, glyphs = [], alpha, stride = 1, offset = 0 } = mask;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0 ||
    !Number.isInteger(stride) || stride < 1 || !Number.isInteger(offset) || offset < 0 ||
    !alpha || (width * height - 1) * stride + offset >= alpha.length ||
    (width + 2) * (height + 2) > 0x7fffffff) return [];
  const w = width + 2;
  const steps = [-w, -w + 1, 1, w + 1, w, w - 1, -1, -w - 1];
  const pixels = readMask(mask, options.threshold ?? 128, w);
  const groups = islands(pixels, steps);
  if (!groups.length) return [];
  const r = radii(pixels, w);
  const covered = new Uint8Array(pixels.length);
  function sample(x: number, y: number) {
    return { x, y, r: Math.max(1, r[(Math.round(y) + 1) * w + Math.round(x) + 1]) };
  }
  const result: BrushStroke[] = [];
  for (const group of groups) {
    const live = thin(group, pixels, w);
    const points = new Map(live.map(i => [i, sample(i % w - 1, Math.floor(i / w) - 1)]));
    const branches = trace(live, pixels, steps).map(line => line.map(i => points.get(i)!));
    const paths = joinBranches(branches).map(path => simplify(path, sample));
    if (!paths.length) {
      const i = group.reduce((a, b) => r[b] > r[a] ? b : a);
      paths.push([sample(i % w - 1, Math.floor(i / w) - 1)]);
    }
    const loops = paths.map(p => p.length > 2 && p[0] === p[p.length - 1]);
    cover(group, paths, w, r, covered, sample);
    paths.forEach((path, index) => {
      const line = orient(path, loops[index]);
      result.push({ points: line, length: lengthOf(line), glyph: glyphFor(line, glyphs) });
    });
  }

  // Sort each band separately so near-equal heights don't make sorting non-transitive.
  result.sort((a, b) => a.glyph - b.glyph || a.points[0].y - b.points[0].y);
  for (let i = 0; i < result.length;) {
    const { glyph, points } = result[i];
    const box = glyphs[glyph];
    const bottom = points[0].y + 0.15 * (box ? box.y1 - box.y0 : height);
    let j = i + 1;
    while (j < result.length && result[j].glyph === glyph && result[j].points[0].y <= bottom) j++;
    const band = result.slice(i, j).sort((a, b) => a.points[0].x - b.points[0].x);
    for (const stroke of band) result[i++] = stroke;
  }
  return result;
}

/** Reserve the glyph pauses first, then divide the remaining time between lifts and ink. */
export function strokeTimeline(strokes: BrushStroke[], options: { lift?: number; glyphPause?: number } = {}): StrokeTiming[] {
  if (!strokes.length) return [];
  const lift = Math.max(0, options.lift ?? 0.18);
  // A single-point dot needs a moment of its own even without a travel distance.
  const weights = strokes.map(s => (s.length > 0 ? s.length : 1) ** 0.85);
  const changes = strokes.map((s, i) => i > 0 && s.glyph !== strokes[i - 1].glyph);
  const count = changes.filter(Boolean).length;
  const pause = Math.min(0.9 / Math.max(1, count), Math.max(0, options.glyphPause ?? 0.012));
  const scale = (1 - pause * count) / ((1 + lift) * weights.reduce((a, b) => a + b));
  let time = 0;
  return weights.map((weight, i) => {
    const duration = weight * scale;
    const start = time + duration * lift + (changes[i] ? pause : 0);
    time = i === weights.length - 1 ? 1 : start + duration;
    return { start, end: time };
  });
}
