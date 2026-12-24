import { describe, expect, it } from 'vitest';
import { strokeTimeline } from './strokes';
import { createWriter, poolsFor, type WriterState } from './writer';
import type { BrushStroke, Ctx2D, InkLook, InkQuality, MakeCanvas } from './types';

const width = 100, height = 60;
const day: InkLook = { ink: '#151515', wet: '#494949', gold: '#efa930', rim: null };
const night: InkLook = { ...day, ink: '#252425', rim: '#ff9856' };
const dry: WriterState = { progress: 1, wet: 0, light: 0, sheen: null };
const strokes: BrushStroke[] = [
  { points: [{ x: 4, y: 8, r: 2 }, { x: 14, y: 8, r: 4 }, { x: 14, y: 38, r: 10 }], glyph: 0, length: 40 },
  { points: [{ x: 45, y: 8, r: 4 }, { x: 75, y: 8, r: 4 }], glyph: 1, length: 30 },
];

interface Call {
  target: string;
  op: string;
  args: unknown[];
}

// A recording surface catches unsupported methods as well as costly property writes.
function recording(quality: InkQuality = 'full', lines = strokes, size = { width, height }) {
  const { width, height } = size;
  const calls: Call[] = [];
  let id = 0;
  function canvas(target: string, w: number, h: number) {
    const log = (op: string, ...args: unknown[]) => calls.push({ target, op, args });
    const surface = { target, width: w, height: h, getContext: (): Ctx2D => ctx };
    const gradient = (op: string, ...args: number[]) => {
      log(op, ...args);
      return { addColorStop: (n: number, colour: string) => log('stop', n, colour) };
    };
    const api: Record<string, unknown> = {
      canvas: surface,
      createLinearGradient: (...args: number[]) => gradient('gradient', ...args),
      createRadialGradient: (...args: number[]) => gradient('radialGradient', ...args),
      createPattern(source: unknown, repeat: string) {
        log('pattern', source, repeat);
        return { source, repeat };
      },
      drawImage(source: { target?: string }, ...args: number[]) {
        log('drawImage', source.target ?? source, ...args);
      },
    };
    for (const op of ['save', 'restore', 'beginPath', 'moveTo', 'lineTo', 'stroke', 'fill',
      'rect', 'clip', 'clearRect', 'fillRect', 'arc', 'translate']) {
      api[op] = (...args: unknown[]) => log(op, ...args);
    }
    const ctx = new Proxy(api, {
      set(obj, key: string, value) {
        log(key, value);
        obj[key] = value;
        return true;
      },
    }) as unknown as Ctx2D;
    return surface;
  }
  const makeCanvas: MakeCanvas = (w, h) => canvas('scratch' + id++, w, h) as unknown as OffscreenCanvas;
  const ctx = canvas('output', width, height).getContext();
  const image = {} as CanvasImageSource;
  const writer = createWriter({ image, width, height, strokes: lines }, { makeCanvas, seed: 12, quality });
  const events = (op: string, target?: string) =>
    calls.filter(c => c.op === op && (!target || target === c.target)).map(c => c.args);
  // Both bleed and lantern glow expand a picture an eighth of the size to cover the output.
  const halos = () => events('drawImage', 'output').filter(([, , , sw, sh, , , w, h]) => sw === Math.ceil(width / 8) && sh === Math.ceil(height / 8) && w === width && h === height);
  /** The sheet a colour was first filled on. */
  const sheetOf = (colour: string) => calls.find(c => c.op === 'fillStyle' && c.args[0] === colour && c.target !== 'output')!.target;
  return { calls, ctx, writer, image, events, halos, sheetOf };
}

/**
 * How many passes the graphics process makes for the calls of one frame: one each time a
 * canvas that has been drawn to is read (drawn onto another, or onto itself), and one for
 * each canvas still holding new drawing at the end.
 */
function passes(calls: Call[]) {
  const drawing = new Set(['drawImage', 'fill', 'fillRect', 'clearRect', 'stroke']);
  const fresh = new Set<string>();
  let count = 0;
  for (const { target, op, args } of calls) {
    if (op === 'drawImage' && typeof args[0] === 'string' && fresh.delete(args[0])) count++;
    if (drawing.has(op)) fresh.add(target);
  }
  return count + fresh.size;
}

/** The canvases drawn to again after they were read, within one frame's calls. */
function redrawn(calls: Call[]) {
  const drawing = new Set(['drawImage', 'fill', 'fillRect', 'clearRect', 'stroke']);
  const read = new Set<string>();
  const again = new Set<string>();
  for (const { target, op, args } of calls) {
    if (drawing.has(op) && read.has(target)) again.add(target);
    if (op === 'drawImage' && typeof args[0] === 'string') read.add(args[0]);
  }
  return [...again];
}

describe('brush position', () => {
  it('interpolates position and radius by distance, and lifts between strokes', () => {
    const { writer } = recording();
    const [a, b] = writer.timeline;
    expect(writer.strokes).toBe(strokes);
    expect(writer.tip(0)).toBeNull();
    expect(writer.tip((a.end + b.start) / 2)).toBeNull();
    expect(writer.tip(a.start)).toMatchObject({ x: 4, y: 8, angle: 0, glyph: 0 });
    const mid = writer.tip((a.start + a.end) / 2)!;
    expect(mid.x).toBe(14);
    expect(mid.y).toBeCloseTo(18);
    expect(mid.r).toBeCloseTo(6);
    expect(mid.angle).toBeCloseTo(Math.PI / 2);
    expect(mid.speed).toBeCloseTo(40 / (a.end - a.start));
    expect(writer.tip(1)).toMatchObject({ x: 75, y: 8, glyph: 1 });
  });

  it('reports each end once across adjacent intervals, including a skip', () => {
    const { writer } = recording();
    const t = writer.timeline[0].end;
    expect(writer.flicks(0, t - 0.001)).toEqual([]);
    const [first] = writer.flicks(0, t);
    expect(first).toMatchObject({ x: 14, y: 38 });
    expect(first.dx).toBeCloseTo(0);
    expect(first.dy).toBeCloseTo(1);
    expect(first.strength).toBeGreaterThan(0);
    const rest = writer.flicks(t, 1);
    expect(rest).toHaveLength(1);
    expect(rest[0]).toMatchObject({ x: 75, y: 8, dx: 1, dy: 0 });
    expect(writer.flicks(0, 1)).toEqual([first, ...rest]);
    expect(writer.flicks(1, 1)).toEqual([]);
  });

  it('handles a single-point dot without a bogus direction or infinite speed', () => {
    const { writer, ctx, events } = recording('lite', [{ points: [strokes[0].points[0]], glyph: 0, length: 0 }]);
    expect(writer.tip(0.5)?.speed).toBe(0);
    expect(writer.flicks(0, 1)).toEqual([]);
    writer.draw(ctx, { ...dry, progress: 0.5 }, day);
    expect(events('arc')[0].slice(0, 3)).toEqual([4, 8, 2.4]);
  });
});

describe('poolsFor', () => {
  const timeline = strokeTimeline(strokes);
  const pools = poolsFor(strokes, timeline, 42);

  it('repeats the same pools and flecks for the same seed', () => {
    expect(poolsFor(strokes, timeline, 42)).toEqual(pools);
    expect(poolsFor(strokes, timeline, 12)).not.toEqual(pools);
  });

  it('swells at each press and leaves a bead when the brush lifts', () => {
    strokes.forEach(({ points }, i) => {
      const first = points[0], last = points.at(-1)!;
      const { start, end } = timeline[i];
      const press = pools.filter(p => p.at === start);
      expect(press).toHaveLength(1);
      expect(press[0]).toMatchObject({ x: first.x, y: first.y });
      expect(press[0].r).toBeGreaterThan(first.r);
      const lift = pools.filter(p => p.at === end && Math.hypot(p.x - last.x, p.y - last.y) <= last.r);
      expect(lift).toHaveLength(1);
    });
  });

  it('leaves just one pool and no flecks for a single point', () => {
    const point = strokes[0].points[0];
    const dot = [{ points: [point], glyph: 0, length: 0 }];
    const times = strokeTimeline(dot);
    const result = poolsFor(dot, times, 42);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ x: point.x, y: point.y, at: times[0].start });
  });

  it('throws flecks only at stroke ends and within four tip radii', () => {
    // This seed produces flecks in addition to the press and lift on each stroke.
    expect(pools.length).toBeGreaterThan(2 * strokes.length);
    for (const pool of pools) {
      if (timeline.some(t => t.start === pool.at)) continue;
      const i = timeline.findIndex(t => t.end === pool.at);
      expect(i).toBeGreaterThanOrEqual(0);
      const last = strokes[i].points.at(-1)!;
      expect(Math.hypot(pool.x - last.x, pool.y - last.y)).toBeLessThanOrEqual(4 * last.r);
    }
  });
});

describe('drawing', () => {
  const mask = 'scratch0', puddles = 'scratch1', shape = 'scratch3';

  it('only stamps new ink, skips unchanged progress, and rebuilds after rewinding', () => {
    const { writer, calls, events, ctx } = recording();
    const { start, end } = writer.timeline[0];
    const draw = (t: number) => writer.draw(ctx, { ...dry, progress: start + (end - start) * t }, day);
    draw(0.5);
    expect(events('clearRect', 'output')).toEqual([[0, 0, width, height]]);
    expect(events('globalCompositeOperation', shape)).toContainEqual(['destination-in']);
    expect(events('drawImage', shape)).toContainEqual([mask, 0, 0]);
    expect(events('drawImage', shape)).toContainEqual([puddles, 0, 0]);
    expect(events('arc', mask)[0].slice(0, 3)).toEqual([4, 8, 2.4]);
    expect(events('arc', mask).at(-1)![1]).toBeCloseTo(18);
    const press = events('arc', puddles);
    expect(press).toHaveLength(1);
    expect(press[0].slice(0, 2)).toEqual([4, 8]);
    calls.length = 0;
    draw(0.5);
    expect(events('arc')).toEqual([]);
    draw(0.75);
    expect(events('arc', mask)[0][1]).toBeCloseTo(18);
    expect(events('arc', mask).at(-1)![1]).toBeCloseTo(28);
    expect(events('arc', puddles)).toEqual([]);
    writer.draw(ctx, { ...dry, progress: end }, day);
    expect(events('arc', puddles).length).toBeGreaterThan(0);
    for (const layer of [mask, puddles]) expect(events('clearRect', layer)).toEqual([]);
    calls.length = 0;
    draw(0.25);
    for (const layer of [mask, puddles]) {
      expect(events('clearRect', layer)).toEqual([[0, 0, width, height]]);
    }
    expect(events('arc', mask)[0][0]).toBe(4);
    expect(events('arc', mask).at(-1)![0]).toBeCloseTo(14);
    expect(events('arc', puddles)).toEqual(press);
    calls.length = 0;
    writer.draw(ctx, { ...dry, progress: 0 }, day);
    expect(events('drawImage')).toEqual([]);
    expect(events('clearRect', 'output')).toHaveLength(1);
  });

  it('fills the whole mask at completion and clears it on rewind', () => {
    const { writer, ctx, events, image } = recording();
    writer.draw(ctx, dry, day);
    expect(events('fillRect', mask)).toEqual([[0, 0, width, height]]);
    expect(events('arc', mask)).toEqual([]);
    expect(events('drawImage', shape)).toEqual([[image, 0, 0], [puddles, 0, 0]]);
    expect(events('drawImage', 'output')).toContainEqual([shape, 0, 0]);
    expect(events('globalCompositeOperation', 'output')).toContainEqual(['source-in']);
    expect(events('fillStyle', 'output')).toContainEqual([day.ink]);
    expect(events('pattern')).toHaveLength(1);
    expect(events('fillStyle', 'output')).toContainEqual([{ source: expect.anything(), repeat: 'repeat' }]);
    for (const op of ['gradient', 'radialGradient', 'stroke', 'filter', 'shadowBlur']) expect(events(op)).toEqual([]);
    expect(events('clearRect', mask)).toEqual([]);
    writer.draw(ctx, { ...dry, progress: 0.3 }, day);
    expect(events('clearRect', mask)).toEqual([[0, 0, width, height]]);
    expect(events('arc', mask).length).toBeGreaterThan(0);
  });

  it('reuses bristle tracks while wet and omits the wet layer once dry', () => {
    const { writer, calls, ctx, events, halos } = recording();
    const state = { ...dry, progress: 0.3, wet: 0.7 };
    writer.draw(ctx, state, day);
    const tracks = calls.find(c => c.op === 'stroke')!.target;
    // The wet gleam is one of the pictures on the look's second sheet.
    const gloss = calls.find(c => c.op === 'gradient')!.target;
    expect(events('gradient', gloss)).toEqual([[0, 0, width, 0]]);
    expect(events('globalCompositeOperation', gloss)).toContainEqual(['destination-in']);
    expect(events('globalCompositeOperation', gloss)).toContainEqual(['source-atop']);
    expect(events('fillStyle', gloss)).toContainEqual([day.wet]);
    expect(events('drawImage', gloss)).toContainEqual([tracks, 0, 0]);
    expect(events('drawImage', 'output').filter(([from]) => from === gloss)).toHaveLength(2);
    expect(events('radialGradient', 'output')).toHaveLength(1);
    expect(halos()).toHaveLength(1);
    expect(events('filter')).toEqual([]);
    expect(events('shadowBlur')).toEqual([]);
    calls.length = 0;
    writer.draw(ctx, { ...state, progress: 0.7 }, day);
    expect(events('stroke')).toEqual([]);
    expect(events('drawImage', gloss)).toContainEqual([tracks, 0, 0]);
    calls.length = 0;
    writer.draw(ctx, { ...state, progress: 0.7, wet: 0 }, day);
    expect(events('stroke')).toEqual([]);
    expect(calls.filter(c => c.target === gloss)).toEqual([]);
    expect(events('drawImage', 'output').filter(([from]) => from === gloss)).toEqual([]);
    expect(events('radialGradient')).toEqual([]);
  });

  it('blends the day and night gold with complementary masks across the split', () => {
    const { writer, calls, ctx, events } = recording();
    const split = { x: 56, soft: 12, day, night };
    writer.draw(ctx, { ...dry, light: 0.85, sheen: 0.45, split }, day);
    // The night's picture is the one other canvas the base colour is filled on at full size.
    const dark = calls.find(c => c.op === 'fillStyle' && c.args[0] === night.ink && events('gradient', c.target).length > 0 && c.target !== 'output')!.target;
    expect(events('gradient', 'output')).toContainEqual([50, 0, 62, 0]);
    expect(events('stop', 'output')).toContainEqual([0.3, day.gold]);
    expect(events('fillStyle')).toContainEqual([night.rim]);
    expect(events('globalCompositeOperation', dark).at(-1)).toEqual(['destination-in']);
    expect(events('globalCompositeOperation', 'output').slice(-2)).toEqual([['destination-out'], ['lighter']]);
    expect(events('drawImage', 'output').at(-1)).toEqual([dark, 0, 0]);
  });

  it('paints only the look that shows where the seam is off the canvas', () => {
    const { writer, calls, ctx, events } = recording();
    // All day: the seam's soft band starts past the right edge.
    writer.draw(ctx, { ...dry, light: 1, split: { x: width + 6, soft: 12, day, night } }, day);
    expect(events('fillStyle')).toContainEqual([day.ink]);
    expect(events('fillStyle')).not.toContainEqual([night.ink]);
    expect(events('fillStyle')).not.toContainEqual([night.rim]);
    expect(events('globalCompositeOperation', 'output')).not.toContainEqual(['lighter']);
    calls.length = 0;
    // All night: it ends before the left edge, and the night's gold goes straight on the output.
    writer.draw(ctx, { ...dry, light: 1, split: { x: -6, soft: 12, day, night } }, day);
    expect(events('fillStyle', 'output')).toContainEqual([night.ink]);
    expect(events('fillStyle')).not.toContainEqual([day.ink]);
    expect(events('fillStyle')).toContainEqual([night.rim]);
    expect(events('globalCompositeOperation', 'output')).not.toContainEqual(['lighter']);
    calls.length = 0;
    // One pixel of the band on the canvas: both again.
    writer.draw(ctx, { ...dry, light: 1, split: { x: width + 5, soft: 12, day, night } }, day);
    expect(events('fillStyle')).toContainEqual([night.ink]);
    expect(events('globalCompositeOperation', 'output')).toContainEqual(['lighter']);
  });

  it('skips bristles, grain and bleed in lite mode and lights the rim only with positive light', () => {
    const { writer, calls, ctx, events, halos, sheetOf } = recording('lite');
    writer.draw(ctx, { ...dry, wet: 1, light: 1 }, day);
    writer.draw(ctx, { ...dry, wet: 1 }, night);
    expect(events('fillStyle')).toContainEqual([day.wet]);
    expect(events('fillStyle')).not.toContainEqual([night.rim]);
    expect(events('stroke')).toEqual([]);
    expect(events('pattern')).toEqual([]);
    // The shadow remains even without a halo.
    expect(events('globalCompositeOperation', 'output')).toContainEqual(['destination-over']);
    expect(halos()).toEqual([]);
    calls.length = 0;
    writer.draw(ctx, { ...dry, wet: 1, light: 1 }, night);
    // The rim's tint is on the first sheet; its top lip, cut from it on the second, is what lights the gold.
    const tints = sheetOf(night.rim!);
    const lip = calls.find(c => c.op === 'drawImage' && c.args[0] === tints && c.target !== 'output' && c.args[6] !== 0)!.target;
    expect(events('drawImage', 'output').some(([from]) => from === lip)).toBe(true);
    expect(halos()).toHaveLength(1);
  });
});

describe('passes on the graphics process', () => {
  // Every canvas drawn to and then read is a pass; built-in graphics manage few a frame.
  const split = { x: 56, soft: 12, day, night };
  const frames = (run: (draw: (state: Partial<WriterState>) => boolean, calls: Call[]) => void, quality: InkQuality = 'full') => {
    const { writer, calls, ctx } = recording(quality);
    run((state) => writer.draw(ctx, { ...dry, ...state }, day), calls);
  };

  it('draws nothing when asked for the picture it has just drawn', () => {
    frames((draw, calls) => {
      for (const state of [{ progress: 0 }, { progress: 0.4, wet: 1 }, { progress: 1, wet: 0.5, light: 1, split }, { progress: 1, sheen: 0.3 }]) {
        expect(draw(state)).toBe(true);
        calls.length = 0;
        expect(draw(state)).toBe(false);
        expect(calls).toEqual([]);
      }
    });
  });

  it('draws again on another canvas, and after any change of state', () => {
    const { writer, ctx, calls } = recording();
    const other = recording().ctx;
    const state = { ...dry, wet: 0.5 };
    expect(writer.draw(ctx, state, day)).toBe(true);
    expect(writer.draw(other, state, day)).toBe(true);
    expect(writer.draw(ctx, state, day)).toBe(true);
    for (const next of [{ ...state, wet: 0.4 }, { ...state, wet: 0.4, sheen: 0.2 }, { ...state, wet: 0.4, sheen: 0.2, light: 1 }, { ...state, progress: 0.9 }]) {
      calls.length = 0;
      expect(writer.draw(ctx, next, night)).toBe(true);
      expect(calls.length).toBeGreaterThan(0);
    }
    calls.length = 0;
    // The same state in another look is another picture too.
    expect(writer.draw(ctx, { ...state, progress: 0.9 }, day)).toBe(true);
  });

  it('never draws to a canvas again once it has been read in the frame', () => {
    for (const quality of ['full', 'lite'] as const) {
      frames((draw, calls) => {
        for (const state of [{ progress: 0.2, wet: 1, light: 1, split }, { progress: 0.5, wet: 1, light: 1, split }, { progress: 1, wet: 0.6, light: 1, split }, { progress: 1, wet: 0, sheen: 0.4, light: 1, split }, { progress: 0.3, wet: 1 }]) {
          calls.length = 0;
          draw(state);
          expect(redrawn(calls)).toEqual([]);
        }
      }, quality);
    }
  });

  it('keeps to a handful of passes a frame while the brush writes', () => {
    frames((draw, calls) => {
      draw({ progress: 0.2, wet: 1 });
      for (const progress of [0.3, 0.4, 0.5, 0.6]) {
        calls.length = 0;
        draw({ progress, wet: 1 });
        // The mask, the pools, the flecks, the silhouette, two sheets and the output.
        expect(passes(calls)).toBeLessThanOrEqual(7);
      }
    });
    // Split by the seam: the night's two sheets and its picture as well.
    frames((draw, calls) => {
      draw({ progress: 0.2, wet: 1, light: 1, split });
      for (const progress of [0.3, 0.4, 0.5, 0.6]) {
        calls.length = 0;
        draw({ progress, wet: 1, light: 1, split });
        expect(passes(calls)).toBeLessThanOrEqual(10);
      }
    });
  });

  it('remakes only the wet gleam as the gold dries, and nothing but the output for the shine', () => {
    frames((draw, calls) => {
      draw({ progress: 1, wet: 1 });
      for (const wet of [0.9, 0.7, 0.55]) {
        calls.length = 0;
        draw({ progress: 1, wet });
        expect(passes(calls)).toBe(2);
      }
      draw({ progress: 1, wet: 0 });
      for (const sheen of [0.1, 0.5, 0.9]) {
        calls.length = 0;
        draw({ progress: 1, wet: 0, sheen });
        expect(passes(calls)).toBe(1);
        expect(new Set(calls.map(c => c.target))).toEqual(new Set(['output']));
      }
    });
    frames((draw, calls) => {
      draw({ progress: 1, wet: 0, light: 1, split });
      calls.length = 0;
      draw({ progress: 1, wet: 0, light: 1, split, sheen: 0.5 });
      // The output and the night's picture.
      expect(passes(calls)).toBe(2);
    });
  });
});

describe('only what the brush changed', () => {
  // A canvas the size of the name on a laptop, with one long stroke across it.
  const size = { width: 1200, height: 300 };
  // (Sampled every few pixels, as real strokes are: a step is found by the samples it passes.)
  const wide: BrushStroke[] = [{ points: Array.from({ length: 101 }, (_, i) => ({ x: 100 + 10 * i, y: 150, r: 6 })), glyph: 0, length: 1000 }];
  const wet: WriterState = { progress: 0, wet: 1, light: 0, sheen: null };
  const big = () => recording('full', wide, size);
  /** The parts of `target` that a frame's calls were confined to. */
  const confined = (calls: Call[], target: string) => calls.flatMap((c, i) =>
    (c.target === target && c.op === 'clip' && calls[i - 1].op === 'rect' ? [calls[i - 1].args as number[]] : []));
  /** Whether the picture was drawn again across its full width in these calls. */
  const whole = (calls: Call[]) => confined(calls, 'output')[0][2] === size.width;

  it('draws again only near the brush as it writes', () => {
    const { writer, ctx, calls } = big();
    writer.draw(ctx, { ...wet, progress: 0.3 }, day);
    expect(whole(calls)).toBe(true);
    for (const progress of [0.32, 0.34, 0.36]) {
      const from = writer.tip(progress - 0.02)!;
      const to = writer.tip(progress)!;
      calls.length = 0;
      expect(writer.draw(ctx, { ...wet, progress }, day)).toBe(true);
      expect(whole(calls)).toBe(false);
      const [[x, y, w, h]] = confined(calls, 'output');
      // The new ink, the bead at both ends of the step and the wet trail behind it.
      expect(x).toBeLessThan(from.x - 6);
      expect(x + w).toBeGreaterThan(to.x + 6);
      expect(y).toBeLessThan(150 - 6);
      expect(y + h).toBeGreaterThan(150 + 6);
      expect(w).toBeLessThan(300);
      expect(h).toBeLessThan(150);
      // Every canvas the frame drew on was confined before it was touched.
      for (const target of new Set(calls.map(c => c.target))) {
        const first = calls.findIndex(c => c.target === target && ['clearRect', 'fillRect', 'drawImage'].includes(c.op));
        const clipped = calls.findIndex(c => c.target === target && c.op === 'clip');
        if (first >= 0 && !/^scratch[013]$/.test(target)) expect(clipped).toBeGreaterThanOrEqual(0);
        if (first >= 0 && clipped >= 0) expect(clipped).toBeLessThan(first);
      }
    }
  });

  it('draws the whole picture when more than one step of the brush has changed', () => {
    const { writer, ctx, calls } = big();
    const other = big().ctx;
    writer.draw(ctx, { ...wet, progress: 0.3 }, day);
    const again = (state: WriterState, look = day, on = ctx) => {
      calls.length = 0;
      writer.draw(on, state, look);
      // (Another canvas keeps its own record: what was made for it here tells as well.)
      return on === ctx ? whole(calls) : calls.some(c => c.op === 'rect' && c.args[2] === size.width && c.args[3] === size.height);
    };
    // The gold drying as well, another look, another canvas, the picture it held two steps ago, the last of the writing.
    expect(again({ ...wet, progress: 0.32, wet: 0.9 })).toBe(true);
    expect(again({ ...wet, progress: 0.34, wet: 0.9 })).toBe(false);
    expect(again({ ...wet, progress: 0.36, wet: 0.9 }, night)).toBe(true);
    expect(again({ ...wet, progress: 0.38, wet: 0.9 }, night, other)).toBe(true);
    expect(again({ ...wet, progress: 0.4, wet: 0.9 }, night)).toBe(true);
    expect(again({ ...wet, progress: 0.42, wet: 0.9 }, night)).toBe(false);
    expect(again({ ...wet, progress: 1, wet: 0.9 }, night)).toBe(true);
    // Rubbed out and written again from the start.
    expect(again({ ...wet, progress: 0.1, wet: 0.9 }, night)).toBe(true);
  });

  it('leaves a look out of a step on the far side of the seam, and makes it whole again when it shows', () => {
    const { writer, ctx, calls, sheetOf } = big();
    const split = { x: 900, soft: 12, day, night };
    writer.draw(ctx, { ...wet, light: 1, split, progress: 0.3 }, day);
    const nightSheet = sheetOf(night.rim!);
    const drawnOn = (target: string) => calls.some(c => c.target === target && ['clearRect', 'fillRect', 'drawImage'].includes(c.op));
    // The brush is far to the left: the night shows only right of x = 894.
    calls.length = 0;
    writer.draw(ctx, { ...wet, light: 1, split, progress: 0.32 }, day);
    expect(whole(calls)).toBe(false);
    expect(drawnOn(nightSheet)).toBe(false);
    expect(calls.some(c => c.op === 'globalCompositeOperation' && c.args[0] === 'lighter')).toBe(false);
    // Nearer the seam the night is wanted again: its sheets are behind, and are made whole.
    let back = 0;
    for (const progress of [0.4, 0.5, 0.6, 0.66, 0.7, 0.72, 0.74, 0.76, 0.78, 0.8, 0.82]) {
      calls.length = 0;
      writer.draw(ctx, { ...wet, light: 1, split, progress }, day);
      if (!drawnOn(nightSheet)) continue;
      back = progress;
      expect(calls.some(c => c.target === nightSheet && c.op === 'rect' && c.args[2] === size.width)).toBe(true);
      break;
    }
    // (The brush is still left of the seam then: its glow and the room round it reach across.)
    expect(back).toBeGreaterThan(0.5);
    expect(writer.tip(back)!.x).toBeLessThan(split.x);
    // And from then on, both looks near the brush only.
    calls.length = 0;
    writer.draw(ctx, { ...wet, light: 1, split, progress: back + 0.02 }, day);
    expect(whole(calls)).toBe(false);
    expect(drawnOn(nightSheet)).toBe(true);
    expect(calls.some(c => c.target === nightSheet && c.op === 'rect' && c.args[2] === size.width)).toBe(false);
  });
});
