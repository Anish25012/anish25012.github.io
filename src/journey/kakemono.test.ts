// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { kakemonoTravel, setKakemono } from './kakemono';

function fixture(contentHeight = 600, windowHeight = 200) {
  const root = document.createElement('div');
  root.dataset.kakemono = '';
  root.innerHTML = `
    <div class="kakemono__paper">
      <div class="kakemono__window">
        <div class="kakemono__content">
          <section data-scene></section>
          <section data-scene></section>
          <section data-scene></section>
        </div>
      </div>
    </div>`;
  const content = root.querySelector<HTMLElement>('.kakemono__content')!;
  const frame = root.querySelector<HTMLElement>('.kakemono__window')!;
  const scenes = Array.from(root.querySelectorAll<HTMLElement>('[data-scene]'));
  const sizes = { contentHeight, windowHeight };
  Object.defineProperty(content, 'scrollHeight', { get: () => sizes.contentHeight });
  Object.defineProperty(frame, 'clientHeight', { get: () => sizes.windowHeight });
  scenes.forEach((scene, index) => {
    Object.defineProperty(scene, 'offsetTop', { value: index * 200 });
    Object.defineProperty(scene, 'offsetHeight', { value: 200 });
  });
  const active = () => scenes.map(scene => scene.hasAttribute('data-active'));
  const property = (name: string) => root.style.getPropertyValue(name);
  return { root, content, frame, sizes, active, property };
}

afterEach(() => vi.unstubAllGlobals());

describe('kakemono', () => {
  it('clamps both ends of the unroll and reading ranges without hiding text', () => {
    const { root, property } = fixture();
    for (const value of [-1, 2, 0]) {
      setKakemono(root, { unroll: value, read: value });
      expect(property('--unroll')).toBe(value > 0 ? '1' : '0');
      expect(property('--kakemono-shift')).toBe(value > 0 ? '-400px' : '0px');
      expect(root.hasAttribute('aria-hidden')).toBe(false);
      expect(root.querySelector('[aria-hidden]')).toBeNull();
    }
  });

  it('marks the scroll as unrolled only above 98%', () => {
    const { root, property } = fixture();
    setKakemono(root, { unroll: 0.981, read: 0 });
    expect(property('--unroll')).toBe('0.981');
    expect(root.hasAttribute('data-unrolled')).toBe(true);
    setKakemono(root, { unroll: 0.98, read: 0 });
    expect(root.hasAttribute('data-unrolled')).toBe(false);
  });

  it('translates the content by the given fraction of its travel', () => {
    const { root, property } = fixture(735, 235);
    expect(kakemonoTravel(root)).toBe(500);
    setKakemono(root, { unroll: 0.45, read: 0.25 });
    expect(property('--kakemono-shift')).toBe('-125px');
  });

  it('keeps short content at the top', () => {
    const { root, property } = fixture(600, 800);
    expect(kakemonoTravel(root)).toBe(0);
    setKakemono(root, { unroll: 1, read: 1 });
    expect(property('--kakemono-shift')).toBe('0px');
  });

  it('activates scenes at 40% visibility and clears them below it', () => {
    const { root, active } = fixture();
    setKakemono(root, { unroll: 1, read: 0.19 });
    expect(active()).toEqual([true, false, false]);
    setKakemono(root, { unroll: 1, read: 0.2 });
    expect(active()).toEqual([true, true, false]);
    setKakemono(root, { unroll: 1, read: 0.31 });
    expect(active()).toEqual([false, true, false]);
    setKakemono(root, { unroll: 1, read: 1 });
    expect(active()).toEqual([false, false, true]);
  });

  it('refreshes cached travel, translation and active scenes on resize', () => {
    const observe = vi.fn();
    let resize!: () => void;
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: () => void) {
        resize = callback;
      }
      observe = observe;
    });
    const { root, frame, content, sizes, property, active } = fixture();
    setKakemono(root, { unroll: 1, read: 0.5 });
    expect(observe).toHaveBeenCalledWith(content);
    expect(observe).toHaveBeenCalledWith(frame);
    sizes.contentHeight = 800;
    sizes.windowHeight = 400;
    resize();
    expect(active()).toEqual([false, true, true]);
    sizes.windowHeight = 200;
    expect(kakemonoTravel(root)).toBe(400);
    resize();
    expect(kakemonoTravel(root)).toBe(600);
    expect(property('--kakemono-shift')).toBe('-300px');
  });
});
