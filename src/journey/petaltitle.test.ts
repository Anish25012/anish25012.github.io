// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountPetalTitle, petalAt, sampleTargets, type PetalTitleOptions } from './petaltitle';

describe('sampleTargets', () => {
  it('samples the strokes deterministically and avoids the gaps', () => {
    const alpha = new Uint8ClampedArray(120 * 90);
    for (let i = 0; i < alpha.length; i++) {
      if (i % 120 < 15 || i % 120 >= 100 || (i >= 4200 && i < 6000)) alpha[i] = 255;
    }
    const points = sampleTargets(alpha, 120, 90, 280);
    expect(points).toEqual(sampleTargets(alpha, 120, 90, 280));
    expect(Math.abs(points.length - 280)).toBeLessThan(10);
    expect(new Set(points.map(({ x, y }) => y * 120 + x)).size).toBe(points.length);
    expect(points.every(({ x, y }) => alpha[y * 120 + x] === 255)).toBe(true);
  });

  it('handles empty masks and fewer pixels than petals', () => {
    expect(sampleTargets(new Uint8ClampedArray(4), 2, 2, 100)).toEqual([]);
    expect(sampleTargets(new Uint8ClampedArray([0, 255]), 2, 1, 100)).toEqual([{ x: 1, y: 0 }]);
  });

  it('keeps a thin isolated stroke between two dense characters', () => {
    const alpha = new Uint8ClampedArray(20 * 60);
    alpha.fill(255, 0, 20 * 20);
    alpha.fill(255, 20 * 31, 20 * 32);
    alpha.fill(255, 20 * 40);
    expect(sampleTargets(alpha, 20, 60, 12).some(p => p.y === 31)).toBe(true);
  });
});

describe('petalAt', () => {
  const path = {
    start: { x: -30, y: 75 }, target: { x: 310, y: 210 }, bend: 0.35, delay: 100, arrival: 1100,
  };

  it('waits at the edge, curls forward and stays exactly on the target after arrival', () => {
    expect(petalAt(path, -1)).toEqual(path.start);
    expect(petalAt(path, 100)).toEqual(path.start);
    expect(petalAt(path, 1100)).toEqual(path.target);
    expect(petalAt(path, 2000)).toEqual(path.target);
    const dx = path.target.x - path.start.x;
    const dy = path.target.y - path.start.y;
    let previous = 0;
    for (let t = 0; t <= 1200; t += 10) {
      const { x, y } = petalAt(path, t);
      const forward = (x - path.start.x) * dx + (y - path.start.y) * dy;
      expect(Number.isFinite(forward)).toBe(true);
      expect(forward).toBeGreaterThanOrEqual(previous);
      previous = forward;
    }
  });

  it('handles a zero-duration flight', () => {
    expect(petalAt({ ...path, arrival: path.delay }, path.delay)).toEqual(path.target);
  });
});

function fixture(options: PetalTitleOptions = {}) {
  const chapter = document.createElement('header');
  chapter.innerHTML = '<span class="chapter__name">Stealth</span>';
  document.body.append(chapter);
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(80, 90, 120, 30));
  const progress = () => ['in', 'out'].map(key => Number(chapter.style.getPropertyValue(`--chapter-${key}`)));
  return { chapter, progress, title: mountPetalTitle(chapter, options) };
}

function mockCanvas() {
  const drawImage = vi.fn();
  const clearRect = vi.fn();
  const noop = () => {};
  const pixels = new Uint8ClampedArray(120 * 30 * 4).fill(255);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    return {
      canvas: this, drawImage, clearRect,
      measureText: () => ({ fontBoundingBoxAscent: 15, fontBoundingBoxDescent: 5 }),
      fillText: noop, getImageData: () => ({ data: pixels }),
      createLinearGradient: () => ({ addColorStop: noop }),
      beginPath: noop, moveTo: noop, bezierCurveTo: noop, lineTo: noop, fill: noop,
      setTransform: noop, resetTransform: noop,
    } as unknown as CanvasRenderingContext2D;
  });
  return { drawImage, clearRect };
}

describe('mountPetalTitle', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['performance', 'requestAnimationFrame', 'cancelAnimationFrame'] });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.replaceChildren();
  });

  it('uses just a short fade for reduced motion without even creating a canvas', async () => {
    const { title, progress, chapter } = fixture({ reducedMotion: () => true });
    const name = chapter.querySelector<HTMLElement>('.chapter__name')!;
    const create = vi.spyOn(document, 'createElement');
    const playing = title.play();
    vi.advanceTimersByTime(160);
    expect(progress()[0]).toBeCloseTo(160 / 300);
    expect(name.style.transform).toBe('none');
    vi.advanceTimersByTime(150);
    await playing;
    expect(progress()).toEqual([1, 0]);
    expect(name.style.transform).toBe('');
    expect(create).not.toHaveBeenCalledWith('canvas');
    const leaving = title.leave();
    vi.advanceTimersByTime(320);
    await leaving;
    expect(progress()).toEqual([1, 1]);
    expect(chapter.style.transform).toBe('');
  });

  it('fades when the browser has no 2D context', async () => {
    const { title, progress } = fixture();
    const context = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const playing = title.play();
    expect(context).toHaveBeenCalled();
    vi.advanceTimersByTime(160);
    expect(progress()[0]).toBeCloseTo(160 / 300);
    vi.advanceTimersByTime(160);
    await playing;
    expect(progress()).toEqual([1, 0]);
    expect(document.querySelector('canvas')).toBeNull();
  });

  it('shows a zero-sized chapter immediately', async () => {
    const { title, chapter, progress } = fixture();
    vi.spyOn(chapter, 'getBoundingClientRect').mockReturnValue(new DOMRect());
    await title.play();
    expect(progress()).toEqual([1, 0]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('leaves over the requested interval and clears data-shown', async () => {
    const { title, progress, chapter } = fixture();
    const leaving = title.leave(640);
    vi.advanceTimersByTime(320);
    expect(progress()).toEqual([1, 0.5]);
    vi.advanceTimersByTime(320);
    await leaving;
    expect(progress()).toEqual([1, 1]);
    expect(chapter.hasAttribute('data-shown')).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('cancels an active gather and settles the pending play on reset', async () => {
    const { title, progress } = fixture();
    const { drawImage, clearRect } = mockCanvas();
    const playing = title.play();
    vi.advanceTimersByTime(400);
    expect(drawImage).toHaveBeenCalled();
    title.reset();
    await playing;
    expect(clearRect.mock.invocationCallOrder.at(-1)).toBeGreaterThan(drawImage.mock.invocationCallOrder.at(-1)!);
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(2000);
    expect(progress()).toEqual([0, 0]);
  });

  it('restarts on one overlay, holds, reveals the HTML, then clears and stops', async () => {
    const { title, progress, chapter } = fixture({ night: () => true, light: true });
    const { drawImage, clearRect } = mockCanvas();
    const first = title.play();
    const canvas = document.querySelector('canvas')!;
    expect(canvas.getAttribute('aria-hidden')).toBe('true');
    expect(canvas.style.pointerEvents).toBe('none');
    vi.advanceTimersByTime(500);
    const replay = title.play();
    await first;
    expect(document.querySelectorAll('canvas')).toHaveLength(1);
    expect(document.querySelector('canvas')).toBe(canvas);
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(1190);
    expect(progress()).toEqual([0, 0]);
    vi.advanceTimersByTime(260);
    expect(progress()[0]).toBeCloseTo(0.5, 1);
    vi.advanceTimersByTime(250);
    await replay;
    expect(progress()).toEqual([1, 0]);
    expect(chapter.hasAttribute('data-shown')).toBe(true);
    expect(clearRect.mock.invocationCallOrder.at(-1)).toBeGreaterThan(drawImage.mock.invocationCallOrder.at(-1)!);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('removes the overlay and stops an active animation on destroy', async () => {
    const { title } = fixture();
    mockCanvas();
    const playing = title.play();
    expect(document.querySelector('canvas')).not.toBeNull();
    title.destroy();
    await playing;
    expect(document.querySelector('canvas')).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });
});
