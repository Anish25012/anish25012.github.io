import { describe, expect, it } from 'vitest';
import { createEngine, type EngineSetup } from './engine';
import { paceFor, MODEST_PACE_MS } from './sequence';
import { FULL, QUICK, type InkKind } from './timing';
import type { Ctx2D, MakeCanvas } from './types';

// Surfaces that take any drawing and note only which of them was drawn to.
function stage(kind: InkKind, pace?: number) {
  const touched: string[] = [];
  let made = 0;
  function surface(name: string, width: number, height: number) {
    const canvas = { name, width, height, getContext: () => ctx };
    const ctx = new Proxy({ canvas } as Record<string, unknown>, {
      get(own, key: string) {
        if (key in own) return own[key];
        if (key === 'createLinearGradient' || key === 'createRadialGradient') return () => ({ addColorStop() {} });
        if (key === 'createPattern') return () => ({});
        return () => { touched.push(name); };
      },
      set(own, key: string, value) {
        own[key] = value;
        return true;
      },
    }) as unknown as Ctx2D;
    return canvas;
  }
  const makeCanvas: MakeCanvas = (w, h) => surface(`scratch${made++}`, w, h) as unknown as OffscreenCanvas;
  // A bar and a dot: enough ink for a stroke or two.
  const width = 120, height = 60;
  const mask = () => ({
    width, height,
    alpha: Uint8Array.from({ length: width * height }, (_, i) => (i % width > 20 && i % width < 100 && Math.floor(i / width) > 24 && Math.floor(i / width) < 36 ? 255 : 0)),
    glyphs: [{ x0: 0, y0: 0, x1: width, y1: height }],
  });
  const setup: EngineSetup = {
    kind, quality: 'full', seed: 7, seam: 1.2, pace,
    name: { image: {} as CanvasImageSource, mask: mask() },
    kana: { image: {} as CanvasImageSource, mask: mask() },
    layout: {
      width: 800, height: 400, dpr: 1, fxScale: 0.6,
      box: { left: 100, top: 100, width, height },
      drop: { x: 500, y: 300 }, bloom: 300,
      sweep: [{ x: -90, y: 250 }, { x: 240, y: 160 }, { x: 560, y: 110 }, { x: 900, y: 40 }],
      sweepWidth: 60,
      quickSweep: [{ x: 60, y: 135 }, { x: 160, y: 128 }, { x: 260, y: 120 }],
      quickWidth: 90,
      reveal: { from: 90, to: 230, lead: 8 },
    },
  };
  const events: string[] = [];
  const engine = createEngine(
    setup,
    { name: surface('name', width, height).getContext(), fx: surface('fx', 480, 240).getContext() },
    makeCanvas,
    (e) => events.push(e.type),
  );
  touched.length = 0;
  /** Draws the frame at `now`; which of the two canvases on the page were drawn to. */
  const frame = (now: number) => {
    touched.length = 0;
    const more = engine.frame(now);
    return { more, name: touched.includes('name'), fx: touched.includes('fx'), any: touched.length > 0 };
  };
  return { frame, events };
}

describe('the pace of the show', () => {
  it('is set only where the page has found modest graphics', () => {
    for (const tier of ['lite', 'recorded', 'fallback']) expect(paceFor(tier)).toBe(MODEST_PACE_MS);
    for (const tier of ['full', undefined, '']) expect(paceFor(tier)).toBe(0);
  });

  it('draws every frame of a 144 Hz screen when no pace is set', () => {
    const { frame } = stage('full');
    for (let i = 0; i < 20; i++) expect(frame(i * 1000 / 144).fx).toBe(true);
  });

  it('draws every other frame of a 144 Hz screen at the modest pace, and every frame at 60 Hz', () => {
    const fast = stage('full', MODEST_PACE_MS);
    const drawn = Array.from({ length: 20 }, (_, i) => fast.frame(i * 1000 / 144).any);
    expect(drawn).toEqual(Array.from({ length: 20 }, (_, i) => i % 2 === 0));
    const usual = stage('full', MODEST_PACE_MS);
    for (let i = 0; i < 20; i++) expect(usual.frame(i * 1000 / 60).any).toBe(true);
  });

  it('keeps the show going through the frames it leaves out', () => {
    const { frame } = stage('quick', MODEST_PACE_MS);
    expect(frame(0).more).toBe(true);
    const skipped = frame(5);
    expect(skipped.any).toBe(false);
    expect(skipped.more).toBe(true);
  });
});

describe('the name canvas', () => {
  it('is drawn once before the brush starts, then left alone until the writing begins', () => {
    const { frame } = stage('full');
    expect(frame(0).name).toBe(true);
    for (let t = 16; t < FULL.name[0]; t += 16) {
      const f = frame(t);
      expect(f.name).toBe(false);
      expect(f.fx).toBe(true);
    }
    expect(frame(FULL.name[0] + 80).name).toBe(true);
    expect(frame(FULL.name[0] + 96).name).toBe(true);
  });

  it('follows the brush in the quick show, and rests once the shine has passed', () => {
    const { frame, events } = stage('quick');
    let moving = 0;
    for (let t = 0; t < QUICK.sweep[1]; t += 16) if (frame(t).name) moving++;
    expect(moving).toBeGreaterThan(QUICK.sweep[1] / 16 / 2);
    // Drying, then the shine: each frame is a new picture.
    expect(frame(QUICK.dry[0] + 200).name).toBe(true);
    expect(frame(QUICK.reveal[0] + 100).name).toBe(true);
    expect(frame(QUICK.reveal[0] + 116).name).toBe(true);
    // After the shine the gold is set: the canvas stands while the effects fade.
    frame(QUICK.reveal[1] + 60);
    frame(QUICK.reveal[1] + 76);
    const rest = frame(QUICK.reveal[1] + 92);
    expect(rest.name).toBe(false);
    expect(events).toContain('dry');
  });
});
