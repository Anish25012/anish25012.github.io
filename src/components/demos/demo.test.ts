import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { playDemo } from './demo';
import { clock } from './player';

describe('demo timeline', () => {
  const frames = new Map<number, FrameRequestCallback>();
  let next = 0;
  const motion = Object.assign(new EventTarget(), { matches: false });
  const cleanups: (() => void)[] = [];

  function tick(now: number) {
    const pending = [...frames.values()];
    frames.clear();
    pending.forEach(fn => fn(now));
  }

  function mount() {
    const panel = document.createElement('section');
    panel.innerHTML = `<div data-player>
      <span data-until="4">First step</span><span data-from="4">Second step</span>
      <div data-full><div data-cover></div><div data-disc><div data-label></div></div></div>
      <span data-elapsed></span><div data-fill></div>
    </div>`;
    const stop = playDemo(panel, panel);
    cleanups.push(stop);
    const get = (name: string) => panel.querySelector<HTMLElement>(`[data-${name}]`)!;
    return { panel, get, stop };
  }

  beforeEach(() => {
    motion.matches = false;
    vi.stubGlobal('matchMedia', () => motion);
    vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => {
      frames.set(++next, fn);
      return next;
    });
    vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  });

  afterEach(() => {
    cleanups.splice(0).forEach(stop => stop());
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('keeps panels independent and resets only the one stopped', async () => {
    const a = mount();
    const b = mount();
    expect(frames.size).toBe(0);
    a.panel.setAttribute('data-active', '');
    b.panel.setAttribute('data-active', '');
    await Promise.resolve();
    tick(100);
    tick(5100);
    expect(a.get('until').style.opacity).toBe('0');
    expect(a.get('from').style.opacity).toBe('1');
    a.panel.removeAttribute('data-active');
    await Promise.resolve();
    expect(a.get('until').style.opacity).toBe('1');
    expect(a.get('elapsed').textContent).toBe('1:08');
    expect(b.get('elapsed').textContent).toBe('1:13');
    expect(frames.size).toBe(1);
    b.stop();
    expect(frames.size).toBe(0);
  });

  it('pauses the timeline while hidden and leaves reduced motion idle', async () => {
    const { panel, get } = mount();
    panel.setAttribute('data-active', '');
    await Promise.resolve();
    tick(0);
    tick(1000);
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(frames.size).toBe(0);
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event('visibilitychange'));
    tick(9000);
    expect(get('elapsed').textContent).toBe('1:09');
    tick(10000);
    expect(get('elapsed').textContent).toBe('1:10');
    motion.matches = true;
    motion.dispatchEvent(new Event('change'));
    expect(frames.size).toBe(0);
    expect(get('from').style.opacity).toBe('');
  });

  it('advances the bar in quarter seconds, reveals the record, holds and loops', async () => {
    const { panel, get } = mount();
    panel.setAttribute('data-active', '');
    await Promise.resolve();
    tick(0);
    tick(499);
    expect(Number(get('fill').style.transform.match(/scaleX\((.*)\)/)?.[1])).toBeCloseTo(68.25 / 215, 5);
    expect(get('elapsed').textContent).toBe('1:08');
    tick(7200);
    expect(get('full').style.opacity).toBe('1');
    expect(get('label').style.transform).toBe('rotate(2turn)');
    expect(get('cover').style.transform).toBe('translateX(-35%)');
    tick(14000);
    const held = get('label').style.transform;
    tick(14999);
    expect(get('label').style.transform).toBe(held);
    tick(15000);
    expect(get('elapsed').textContent).toBe('1:08');
    expect(get('full').style.opacity).toBe('0');
    expect(clock(120.75)).toBe('2:00');
  });
});
