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
function recording(quality: InkQuality = 'full', lines = strokes) {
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
      'rect', 'clip', 'clearRect', 'fillRect', 'arc']) {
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
  // Both bleed and lantern glow expand a smaller canvas to cover the output.
  const halos = () => events('drawImage', 'output').filter(([, , , w, h]) => w === width && h === height);
  return { calls, ctx, writer, image, events, halos };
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
    const gloss = calls.find(c => c.op === 'gradient')!.target;
    expect(events('gradient', gloss)).toEqual([[0, 0, width, 0]]);
    expect(events('globalCompositeOperation', gloss)).toContainEqual(['destination-in']);
    expect(events('globalCompositeOperation', gloss)).toContainEqual(['source-atop']);
    expect(events('fillStyle', gloss)).toContainEqual([day.wet]);
    expect(events('drawImage', gloss)).toContainEqual([tracks, 0, 0]);
    expect(events('drawImage', 'output')).toContainEqual([gloss, 0, 0]);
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
    expect(events('drawImage', gloss)).toEqual([]);
    expect(events('drawImage', 'output')).not.toContainEqual([gloss, 0, 0]);
    expect(events('radialGradient')).toEqual([]);
  });

  it('blends the day and night gold with complementary masks across the split', () => {
    const { writer, calls, ctx, events } = recording();
    const split = { x: 56, soft: 12, day, night };
    writer.draw(ctx, { ...dry, light: 0.85, sheen: 0.45, split }, day);
    const dark = calls.find(c => c.op === 'fillStyle' && c.args[0] === night.ink)!.target;
    expect(events('gradient', 'output')).toContainEqual([50, 0, 62, 0]);
    expect(events('stop', 'output')).toContainEqual([0.3, day.gold]);
    expect(events('fillStyle')).toContainEqual([night.rim]);
    expect(events('globalCompositeOperation', dark).at(-1)).toEqual(['destination-in']);
    expect(events('globalCompositeOperation', 'output').slice(-2)).toEqual([['destination-out'], ['lighter']]);
    expect(events('drawImage', 'output').at(-1)).toEqual([dark, 0, 0]);
  });

  it('skips bristles, grain and bleed in lite mode and lights the rim only with positive light', () => {
    const { writer, calls, ctx, events, halos } = recording('lite');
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
    const rim = calls.find(c => c.op === 'fillStyle' && c.args[0] === night.rim)!.target;
    expect(events('drawImage', 'output')).toContainEqual([rim, 0, 0]);
    expect(halos()).toHaveLength(1);
  });
});
