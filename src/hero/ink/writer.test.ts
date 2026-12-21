import { describe, expect, it } from 'vitest';
import { createWriter, type WriterState } from './writer';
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
    const surface = { width: w, height: h, getContext: (): Ctx2D => ctx };
    const api: Record<string, unknown> = {
      canvas: surface,
      createLinearGradient(...args: number[]) {
        log('gradient', ...args);
        return { addColorStop: (n: number, colour: string) => log('stop', n, colour) };
      },
    };
    for (const op of ['save', 'restore', 'beginPath', 'moveTo', 'lineTo', 'stroke', 'fill',
      'rect', 'clip', 'clearRect', 'fillRect', 'drawImage', 'arc']) {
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
  return { calls, ctx, writer, image, events };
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

describe('drawing', () => {
  it('only stamps new ink, skips unchanged progress, and rebuilds after rewinding', () => {
    const { writer, calls, events, ctx } = recording();
    const { start, end } = writer.timeline[0];
    const draw = (t: number) => writer.draw(ctx, { ...dry, progress: start + (end - start) * t }, day);
    draw(0.5);
    expect(events('clearRect', 'output')).toEqual([[0, 0, width, height]]);
    expect(events('globalCompositeOperation')).toContainEqual(['destination-in']);
    expect(events('arc')[0].slice(0, 3)).toEqual([4, 8, 2.4]);
    expect(events('arc').at(-1)![1]).toBeCloseTo(18);
    calls.length = 0;
    draw(0.5);
    expect(events('arc')).toEqual([]);
    draw(0.75);
    expect(events('arc')[0][1]).toBeCloseTo(18);
    expect(events('arc').at(-1)![1]).toBeCloseTo(28);
    expect(events('clearRect', 'scratch0')).toEqual([]);
    calls.length = 0;
    draw(0.25);
    expect(events('clearRect', 'scratch0')).toEqual([[0, 0, width, height]]);
    expect(events('arc')[0][0]).toBe(4);
    calls.length = 0;
    writer.draw(ctx, { ...dry, progress: 0 }, day);
    expect(events('drawImage')).toEqual([]);
    expect(events('clearRect', 'output')).toHaveLength(1);
  });

  it('skips straight to a clean hand-off and clears the complete mask on rewind', () => {
    const { writer, ctx, events, image } = recording();
    writer.draw(ctx, dry, day);
    expect(events('drawImage')).toEqual([[image, 0, 0]]);
    expect(events('globalCompositeOperation', 'output')).toContainEqual(['source-in']);
    expect(events('fillStyle')).toEqual([[day.ink]]);
    expect(events('fillRect', 'output')).toEqual([[0, 0, width, height]]);
    expect(events('fillRect', 'scratch0')).toEqual([[0, 0, width, height]]);
    for (const op of ['gradient', 'arc', 'stroke', 'filter', 'shadowBlur']) expect(events(op)).toEqual([]);
    writer.draw(ctx, { ...dry, progress: 0.3 }, day);
    expect(events('clearRect', 'scratch0')).toHaveLength(1);
  });

  it('clips wet bristles and gold to the ink, blends the split and caches tracks', () => {
    const { writer, calls, ctx, events } = recording();
    const state = { progress: 0.6, light: 0.85, wet: 0.7, sheen: 0.45, split: { x: 56, soft: 12, day, night } };
    writer.draw(ctx, state, day);
    expect(events('gradient')).toContainEqual([50, 0, 62, 0]);
    expect(events('stop')).toContainEqual([0.42, day.gold]);
    expect(events('globalCompositeOperation')).toContainEqual(['source-atop']);
    expect(events('globalCompositeOperation')).toContainEqual(['destination-over']);
    expect(events('fillStyle')).toContainEqual([night.rim]);
    expect(events('fillStyle')).toContainEqual([day.wet]);
    expect(events('stroke').length).toBeGreaterThan(0);
    expect(events('filter')).toEqual([]);
    expect(events('shadowBlur')).toEqual([]);
    calls.length = 0;
    writer.draw(ctx, { ...state, progress: 0.7 }, day);
    expect(events('stroke')).toEqual([]);
  });

  it('uses no bristles in lite mode and only lights ink with a rim and positive light', () => {
    const { writer, ctx, events } = recording('lite');
    writer.draw(ctx, { ...dry, wet: 1, light: 1 }, day);
    writer.draw(ctx, { ...dry, wet: 1 }, night);
    expect(events('fillStyle')).toContainEqual([day.wet]);
    expect(events('stroke')).toEqual([]);
    expect(events('globalCompositeOperation')).not.toContainEqual(['destination-over']);
  });
});
