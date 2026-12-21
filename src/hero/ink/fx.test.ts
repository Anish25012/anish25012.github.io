import { describe, expect, it } from 'vitest';
import { createInkFx } from './fx';
import type { Ctx2D, InkLook, InkQuality, MakeCanvas } from './types';

const look: InkLook = { ink: '#191620', wet: '#302733', rim: '#fca', gold: '#fb0' };
const at = { x: 400, y: 350 };
const right = { x: 1, y: 0 };
const path = [{ x: 0, y: 0 }, { x: 100, y: 50 }, { x: 200, y: 0 }];
const options = { opacity: 0.8, hold: 50, fade: 150 };
type Call = [string, ...unknown[]];

// Record the visible commands separately from sprite construction. A cache
// hit should be indistinguishable from the first use of the same image.
function recording(quality: InkQuality = 'full', seed = 17) {
  const calls: Call[] = [];
  const forbidden: string[] = [];
  let canvases = 0;
  function context(main: boolean) {
    return new Proxy({} as Ctx2D, {
      get(_, key: string) {
        if (key === 'createRadialGradient') return () => ({ addColorStop() {} });
        return (...args: unknown[]) => {
          if (!main) return;
          if (key === 'drawImage') {
            const canvas = args[0] as OffscreenCanvas;
            args[0] = [canvas.width, canvas.height];
          }
          calls.push([key, ...args]);
        };
      },
      set(_, key: string, value) {
        if (key === 'filter' || key === 'shadowBlur') forbidden.push(key);
        if (main) calls.push([key, value]);
        return true;
      },
    });
  }
  const makeCanvas: MakeCanvas = (width, height) => {
    canvases++;
    return { width, height, getContext: () => context(false) } as unknown as OffscreenCanvas;
  };
  const fx = createInkFx({ quality, seed, makeCanvas });
  const ctx = context(true);
  fx.resize(800, 600);
  function draw(now: number, light = 0) {
    calls.length = 0;
    fx.draw(ctx, now, look, light);
    return calls.slice();
  }
  return { fx, draw, forbidden, made: () => canvases };
}

function scene(seed = 17) {
  const r = recording('full', seed);
  const { fx } = r;
  fx.drop(at, 10, 300);
  fx.splash(at, 280, 280);
  fx.sweep(path, 70, 300, 400, options);
  fx.flecks(at, right, 315, 0.7);
  fx.petals(at, right, 320, 12);
  return r;
}

const images = (calls: Call[]) => calls.filter(([name]) => name === 'drawImage').length;

describe('ink effects', () => {
  it('clears first in CSS pixels, including when empty, and reuses sprites', () => {
    const r = scene();
    expect(r.made()).toBe(0);
    expect(r.draw(0)[0]).toEqual(['clearRect', 0, 0, 800, 600]);
    expect(r.draw(530, 1)[0]).toEqual(['clearRect', 0, 0, 800, 600]);
    const warmed = r.made();
    expect(warmed).toBeGreaterThan(0);
    r.draw(570, 1);
    expect(r.made()).toBe(warmed);
    expect(r.forbidden).toEqual([]);
    r.fx.clear();
    r.fx.resize(360, 700);
    expect(r.draw(540)[0]).toEqual(['clearRect', 0, 0, 360, 700]);
    expect(images(r.draw(540))).toBe(0);
    expect(r.fx.busy(540)).toBe(false);
    expect(r.fx.sweepTip(540)).toBeNull();
  });

  it('replays the same frame across instances, skipped frames and rewinds past expiry', () => {
    const a = scene();
    const b = scene();
    const frame = a.draw(390, 1);
    expect(b.draw(390, 1)).toEqual(frame);
    expect(a.draw(390, 1)).toEqual(frame);
    expect(scene(18).draw(390, 1)).not.toEqual(frame);
    expect(a.draw(395, 1)).not.toEqual(frame);
    a.draw(3000);
    a.draw(20);
    a.draw(720);
    expect(a.draw(390, 1)).toEqual(frame);
  });

  it('falls from above, blooms on impact and fades out', () => {
    const { fx, draw } = recording();
    const impact = 100 + 210;
    const bloomEnd = impact + 260;
    const expiry = bloomEnd + 1600;
    fx.drop(at, 100, 280);
    expect(fx.busy(99)).toBe(false);
    expect(fx.busy(100)).toBe(true);
    expect(draw(100)).toContainEqual(['translate', at.x, at.y - 240]);
    expect(draw(impact - 1).some(([key]) => key === 'arc')).toBe(false);
    expect(draw(impact)).toContainEqual(['scale', 1, 0.28]);
    expect(draw(bloomEnd).filter(([key]) => key === 'arc')).toHaveLength(3);
    expect(fx.busy(expiry - 1)).toBe(true);
    expect(fx.busy(expiry)).toBe(false);
    expect(images(draw(expiry))).toBe(0);
  });

  it.each(['full', 'lite'] as const)('caps concurrent %s petals and frees expired slots without a draw', quality => {
    const { fx, draw } = recording(quality);
    const cap = quality === 'full' ? 140 : 36;
    fx.petals(at, right, 0, 20);
    fx.petals(at, right, 100, 200);
    expect(images(draw(150))).toBe(cap);
    expect(draw(150, 1)).toEqual(draw(150));
    expect(fx.busy(2300)).toBe(false);
    fx.petals(at, right, 2300, cap);
    expect(images(draw(2400))).toBe(cap);
  });

  it('reserves places for bursts already scheduled later', () => {
    const { fx, draw } = recording('lite');
    fx.petals(at, right, 500, 27);
    fx.petals(at, right, 0, 20);
    expect(images(draw(100))).toBe(9);
    expect(images(draw(600))).toBe(36);
  });

  it('throws fewer droplets on lite and settles within 700 ms', () => {
    const full = recording();
    const lite = recording('lite');
    for (const r of [full, lite]) {
      r.fx.splash(at, 10, 190);
      expect(r.fx.busy(400)).toBe(true);
      expect(r.fx.busy(710)).toBe(false);
      expect(images(r.draw(710))).toBe(0);
    }
    const crown = (calls: Call[]) => calls.filter(([name]) => name === 'rotate').length;
    // Three big blobs accompany the crown at both quality settings.
    expect(crown(full.draw(100))).toBe(35);
    expect(crown(lite.draw(100))).toBe(15);
    expect(images(lite.draw(100))).toBeLessThan(images(full.draw(100)));
    expect(images(full.draw(100, 1))).toBeGreaterThan(images(full.draw(100)));
  });

  it('uses the same eased path through the control points and stops reporting the tip during hold', () => {
    const { fx, draw } = recording();
    fx.sweep(path, 50, 100, 400, options);
    expect(fx.sweepTip(99)).toBeNull();
    expect(fx.sweepTip(100)).toMatchObject(path[0]);
    expect(fx.sweepTip(200)!.x).toBeLessThan(50);
    const middle = fx.sweepTip(300)!;
    expect(middle.x).toBeCloseTo(100);
    expect(middle.y).toBeCloseTo(50);
    expect(middle.angle).toBeCloseTo(0);
    expect(fx.sweepTip(500)).toMatchObject(path[2]);
    expect(fx.sweepTip(501)).toBeNull();
    expect(draw(540)).toContainEqual(['globalAlpha', 0.8]);
    expect(draw(625)).toContainEqual(['globalAlpha', 0.4]);
    expect(fx.busy(699)).toBe(true);
    expect(fx.busy(700)).toBe(false);
  });

  it.each(['full', 'lite'] as const)('sends %s flecks along dir and leaves the splats until fadeAll', quality => {
    const { fx, draw } = recording(quality);
    fx.flecks(at, { x: 0, y: -1 }, 0, 1);
    const dots = (t: number) => draw(t).filter(([name]) => name === 'translate');
    const initial = dots(20);
    expect(initial).toHaveLength(quality === 'full' ? 7 : 3);
    dots(80).forEach(([, x, y], i) => {
      expect(y).toBeLessThan(initial[i][2] as number);
      expect(at.y - Number(y)).toBeGreaterThan(Math.abs(Number(x) - at.x));
    });
    expect(draw(300)).toEqual(draw(3000));
    fx.fadeAll(3000, 200);
    expect(draw(3100)).toContainEqual(['globalAlpha', 0.5]);
    expect(fx.busy(3199)).toBe(true);
    expect(fx.busy(3200)).toBe(false);
    expect(images(draw(3200))).toBe(0);
  });

  it('cuts off the whole scene together and supports an immediate fade', () => {
    const { fx, draw } = scene();
    fx.fadeAll(400, 100);
    expect(fx.busy(499)).toBe(true);
    expect(fx.busy(500)).toBe(false);
    expect(images(draw(500))).toBe(0);
    expect(fx.sweepTip(500)).toBeNull();
    expect(fx.sweepTip(700)).toBeNull();
    fx.flecks(at, right, 600, 0);
    expect(images(draw(620))).toBe(3);
    fx.fadeAll(620, 0);
    expect(fx.busy(620)).toBe(false);
  });
});
