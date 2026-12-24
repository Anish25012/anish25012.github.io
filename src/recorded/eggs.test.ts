import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emit } from '../site/events';
import { STATIONS } from '../world/path';
import {
  CAMERAS, createStorm, createSwarm, FIREFLIES, lanternPoints, MAX_PETALS, mayStart, mountRecordedEggs, petalColour,
  poseFirefly, poseStorm, textCover, viewFrom, type FireflyPose, type PetalPose,
} from './eggs';

const rest = { atRest: true, station: 1, theme: 'night' as const, reducedMotion: false, hidden: false };
const petal = (): PetalPose => ({ shown: false, x: 0, y: 0, a: 0, b: 0, c: 0, d: 0, light: 0, glow: 0 });
const fly = (): FireflyPose => ({ x: 0, y: 0, size: 0, light: 0 });
/** The same numbers every time. */
const seeded = () => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; };

describe('when an egg may start', () => {
  it('is only at rest, in sight, and with motion', () => {
    for (const egg of ['hanami', 'fireflies'] as const) {
      expect(mayStart(egg, rest)).toBe(true);
      expect(mayStart(egg, { ...rest, atRest: false })).toBe(false);
      expect(mayStart(egg, { ...rest, reducedMotion: true })).toBe(false);
      expect(mayStart(egg, { ...rest, hidden: true })).toBe(false);
    }
  });

  it('is anywhere for the petals, but at night at a stop for the fireflies', () => {
    expect(mayStart('hanami', { ...rest, station: 0, theme: 'day' })).toBe(true);
    expect(mayStart('hanami', { ...rest, theme: 'day' })).toBe(true);
    expect(mayStart('fireflies', { ...rest, station: 0 })).toBe(false);
    expect(mayStart('fireflies', { ...rest, theme: 'day' })).toBe(false);
  });
});

describe('the recording\'s camera', () => {
  it('stands where the live one does at every stop', () => {
    expect(CAMERAS).toHaveLength(STATIONS.length);
    STATIONS.forEach((s, i) => {
      if (i === 0) return; // (the opening has a scene of its own)
      expect(CAMERAS[i]).toEqual({ eye: s.camera.toArray(), target: s.target.toArray() });
    });
  });

  it('has square, upright axes', () => {
    const { right, up, ahead } = viewFrom(1, 1920, 960);
    const dot = (a: number[], b: number[]) => a.reduce((sum, v, i) => sum + v * b[i], 0);
    expect(dot(right, up)).toBeCloseTo(0);
    expect(dot(up, ahead)).toBeCloseTo(0);
    expect(up[1]).toBeGreaterThan(0.9);
    expect(right[0]).toBeGreaterThan(0.9);
  });

  it('shows the picture larger on a window wider than it, as the video is', () => {
    expect(viewFrom(1, 1200, 900).focal).toBe(viewFrom(1, 1800, 900).focal);
    expect(viewFrom(1, 3600, 900).focal).toBeCloseTo(2 * viewFrom(1, 1800, 900).focal);
  });
});

describe('the petals', () => {
  it('are never more than allowed, and enough on any screen', () => {
    for (const station of [0, 1, 5]) {
      for (const [w, h] of [[390, 844], [1366, 768], [1920, 1080], [3440, 1440]]) {
        const { petals } = createStorm(station, w, h, seeded());
        expect(petals.length).toBeLessThanOrEqual(MAX_PETALS);
        expect(petals.length).toBeGreaterThan(MAX_PETALS * 0.7);
      }
    }
  });

  it.each([0, 1])('come from nothing and go back to nothing (station %i)', (station) => {
    const storm = createStorm(station, 1920, 1080, seeded());
    const shown = (s: number) => storm.petals.filter((_, i) => poseStorm(storm, i, s, petal()).shown).length;
    expect(shown(0)).toBe(0);
    expect(shown(storm.seconds / 2)).toBeGreaterThan(30);
    expect(shown(storm.seconds)).toBe(0);
  });

  it.each([0, 1, 3])('are drawn at a sensible size, squeezed but never stretched (station %i)', (station) => {
    const storm = createStorm(station, 1920, 1080, seeded());
    const p = petal();
    for (let s = 0; s < storm.seconds; s += 0.25) {
      for (let i = 0; i < storm.petals.length; i++) {
        if (!poseStorm(storm, i, s, p).shown) continue;
        for (const v of [p.x, p.y, p.a, p.b, p.c, p.d]) expect(Number.isFinite(v)).toBe(true);
        expect(Math.hypot(p.a, p.b)).toBeLessThan(80);
        expect(Math.hypot(p.c, p.d)).toBeLessThan(80);
        expect(p.light).toBeGreaterThanOrEqual(0);
        expect(p.light).toBeLessThanOrEqual(1);
      }
    }
  });

  it('are pink by day and amber at night', () => {
    const [dr, dg, db] = petalColour(false, 'day', 1, 0.7);
    expect(dr).toBeGreaterThan(db);
    expect(db).toBeGreaterThan(dg);
    const [nr, ng, nb] = petalColour(false, 'night', 1, 0.7);
    expect(nr).toBeGreaterThan(ng);
    expect(ng).toBeGreaterThan(nb);
  });
});

describe('the fireflies', () => {
  const swarm = createSwarm(2, 1920, 1080, 700, 500, seeded());
  const all = (s: number) => swarm.flies.map((_, i) => poseFirefly(swarm, i, s, fly()));

  it('have a point of the character each, inside its square', () => {
    const points = lanternPoints();
    expect(points).toHaveLength(FIREFLIES);
    for (const [x, y] of points) {
      expect(Math.abs(x)).toBeLessThan(0.5);
      expect(Math.abs(y)).toBeLessThan(0.5);
    }
  });

  it('hold the character round the pointer, upright, all alight', () => {
    const held = all(3);
    const span = (2.6 * swarm.view.focal) / 7;
    lanternPoints().forEach(([gx, gy], i) => {
      expect(Math.abs(held[i].x - (700 + gx * span))).toBeLessThan(span * 0.05);
      expect(Math.abs(held[i].y - (500 - gy * span))).toBeLessThan(span * 0.05);
      expect(held[i].light).toBe(1);
    });
  });

  it('set off one after another, and are out before and after', () => {
    expect(all(0).every((p) => p.light === 0)).toBe(true);
    const lit = all(0.4).filter((p) => p.light > 0).length;
    expect(lit).toBeGreaterThan(0);
    expect(lit).toBeLessThan(FIREFLIES);
    expect(all(7.1).every((p) => p.light < 1e-6)).toBe(true);
  });
});

describe('text', () => {
  it('is kept clear, with a soft edge', () => {
    const rects = [{ left: 100, top: 100, right: 200, bottom: 200 }];
    expect(textCover(rects, 150, 150)).toBe(1);
    expect(textCover(rects, 224, 150)).toBeCloseTo(0.5);
    expect(textCover(rects, 260, 150)).toBe(0);
    expect(textCover([], 150, 150)).toBe(0);
  });
});

describe('playing', () => {
  let frames: Map<number, FrameRequestCallback>;
  let id: number;
  let now: number;
  let atRest: boolean;
  const step = (ms: number) => {
    now += ms;
    const due = [...frames.values()];
    frames.clear();
    due.forEach((fn) => fn(now));
  };
  /** (Every one mounted goes on listening: only the latest plays.) */
  let latest: object;
  const mount = () => {
    const layer = document.createElement('div');
    const eggs = mountRecordedEggs({ layer, atRest: () => atRest && latest === layer, station: () => 1, theme: () => 'night', reducedMotion: () => false });
    latest = layer;
    return { eggs, canvas: () => layer.querySelector('canvas'), layer };
  };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    frames = new Map();
    id = 0;
    now = 1000;
    atRest = true;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => { frames.set(++id, fn); return id; });
    vi.stubGlobal('cancelAnimationFrame', (n: number) => { frames.delete(n); });
    const gradient = { addColorStop: () => undefined };
    const context = new Proxy({}, { get: (_, name) => (name === 'createRadialGradient' ? () => gradient : () => undefined), set: () => true });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('has no canvas and asks for no frames until an egg plays, and none after it', () => {
    const { eggs, canvas } = mount();
    expect(canvas()).toBeNull();
    emit('aj:hanami');
    expect(eggs.busy()).toBe(true);
    expect(canvas()!.width).toBe(innerWidth);
    for (let i = 0; i < 61; i++) step(100);
    expect(eggs.busy()).toBe(false);
    expect(frames.size).toBe(0);
    vi.advanceTimersByTime(200);
    expect(canvas()!.width).toBe(0);
  });

  it('ends at once when stopped, and can play again before it has faded', () => {
    const { eggs, canvas, layer } = mount();
    emit('aj:firefly-gather', { x: 300, y: 300 });
    step(16);
    eggs.stop();
    expect(eggs.busy()).toBe(false);
    expect(frames.size).toBe(0);
    expect(canvas()!.dataset.on).toBeUndefined();
    emit('aj:hanami');
    vi.advanceTimersByTime(500);
    expect(canvas()!.width).toBe(innerWidth);
    expect(canvas()!.dataset.on).toBe('');
    expect(layer.querySelectorAll('canvas')).toHaveLength(1);
    eggs.stop();
  });

  it('plays nothing during a move', () => {
    atRest = false;
    const { eggs, canvas } = mount();
    emit('aj:hanami');
    emit('aj:firefly-gather', { x: 300, y: 300 });
    expect(eggs.busy()).toBe(false);
    expect(canvas()).toBeNull();
  });
});
