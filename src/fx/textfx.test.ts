import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { canShedPetal, petalSlot } from './petals';
import { rippleOffset } from './ripple';
import { heroLight, isTap, mountTextFx } from './textfx';

describe('text effect limits', () => {
  it('damps the wave with distance and bounds both heading sizes', () => {
    for (const lift of [0.04, 0.06]) {
      expect(rippleOffset(0, lift)).toBe(-lift);
      for (let d = 0; d < 3; d += 0.05) {
        expect(Math.abs(rippleOffset(d, lift))).toBeLessThanOrEqual(lift);
      }
      expect(rippleOffset(1.5, lift)).toBeGreaterThan(0);
      expect(rippleOffset(2, lift)).toBeLessThan(rippleOffset(1.5, lift));
      expect(rippleOffset(4, lift)).toBe(0);
    }
  });

  it('caps the pool and reuses the first expired petal', () => {
    const expires: number[] = [];
    for (let i = 0; i < 25; i++) {
      const slot = petalSlot(expires, 0);
      if (slot >= 0) expires[slot] = 2000;
    }
    expect(expires).toHaveLength(10);
    expect(petalSlot(expires, 1999)).toBe(-1);
    expires[3] = 1800;
    expect(petalSlot(expires, 1800)).toBe(3);
  });

  it('spaces out petals on mouse movement', () => {
    expect(canShedPetal(100, 279)).toBe(false);
    expect(canShedPetal(100, 280)).toBe(true);
  });

  it('rejects long presses and travel of ten pixels in any direction', () => {
    expect(isTap(250, -5, 6)).toBe(true);
    expect(isTap(251, 0, 0)).toBe(false);
    expect(isTap(100, 6, -8)).toBe(false);
  });

  it('uses lantern light only to the right of the seam', () => {
    expect(heroLight(0.4, 1000, 400)).toBe('255 214 140');
    expect(heroLight(0.4, 1000, 401)).toBe('255 170 90');
    expect(heroLight(-0.06, 390, 0)).toBe('255 170 90');
    expect(heroLight(1.06, 390, 390)).toBe('255 214 140');
  });
});

describe('mountTextFx', () => {
  let cleanup: () => void;
  let motion: EventTarget & { matches: boolean };
  let dark: EventTarget & { matches: boolean };
  let name: HTMLElement;
  let copies: HTMLElement[];
  const animate = vi.fn(() => ({ cancel: vi.fn() }));

  function pointer(type: string, pointerType = 'mouse', clientX = 0) {
    const event = new PointerEvent(type, { pointerType, clientX, cancelable: true, bubbles: true });
    name.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  }

  beforeEach(() => {
    vi.useFakeTimers();
    motion = Object.assign(new EventTarget(), { matches: false });
    dark = Object.assign(new EventTarget(), { matches: false });
    vi.stubGlobal('matchMedia', (query: string) => query === '(prefers-color-scheme: dark)' ? dark : motion);
    Object.defineProperty(Element.prototype, 'animate', { configurable: true, value: animate });
    const letter = '<span class="hero__letter"><span data-fx-letter data-fx-index="0">A</span></span>';
    document.body.innerHTML = `
      <div data-hero style="--seam:0.5"><div data-fx="name">${letter.repeat(3)}</div></div>
      <h2 data-fx="title">Java marking system</h2>`;
    name = document.querySelector('[data-fx="name"]')!;
    copies = [...name.querySelectorAll<HTMLElement>('[data-fx-letter]')];
  });

  afterEach(() => {
    cleanup();
    delete document.documentElement.dataset.theme;
    document.body.replaceChildren();
    Reflect.deleteProperty(Element.prototype, 'animate');
    animate.mockClear();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('follows the effective page theme outside the hero and stops on cleanup', async () => {
    const html = document.documentElement;
    const title = document.querySelector('h2')!;
    const isDay = () => title.classList.contains('fx-day');
    cleanup = mountTextFx();
    expect(isDay()).toBe(true);
    expect(name.classList.contains('fx-day')).toBe(false);

    dark.matches = true;
    dark.dispatchEvent(new Event('change'));
    expect(isDay()).toBe(false);
    html.dataset.theme = 'day';
    await Promise.resolve();
    expect(isDay()).toBe(true);
    expect(name.classList.contains('fx-day')).toBe(false);

    html.dataset.theme = 'night';
    await Promise.resolve();
    dark.matches = false;
    dark.dispatchEvent(new Event('change'));
    expect(isDay()).toBe(false);
    delete html.dataset.theme;
    await Promise.resolve();
    expect(isDay()).toBe(true);

    cleanup();
    dark.dispatchEvent(new Event('change'));
    html.dataset.theme = 'day';
    await Promise.resolve();
    expect(isDay()).toBe(false);
  });

  it('keeps words together, preserves the heading name and restores its text node', () => {
    const title = document.querySelector('h2')!;
    const text = title.firstChild;
    cleanup = mountTextFx();
    expect(title.textContent).toBe('Java marking system');
    expect(title.getAttribute('aria-label')).toBe(title.textContent);
    expect([...title.querySelectorAll('.fx-word')].map((word) => word.textContent))
      .toEqual(['Java', 'marking', 'system']);
    const letters = title.querySelectorAll<HTMLElement>('[data-fx-letter]');
    expect(letters).toHaveLength(17);
    letters.forEach((letter, index) => {
      expect(letter.dataset.fxIndex).toBe(String(index));
      expect(letter.closest('[aria-hidden="true"]')).toBeTruthy();
    });
    cleanup();
    expect(title.firstChild).toBe(text);
    expect(title.hasAttribute('aria-label')).toBe(false);
  });

  it('moves all copies together, leaves the entrance alone and stops at rest', () => {
    cleanup = mountTextFx();
    const measure = vi.spyOn(copies[0], 'getBoundingClientRect');
    pointer('pointerenter');
    pointer('pointermove');
    vi.advanceTimersByTime(80);
    expect(animate).toHaveBeenCalledTimes(1);
    expect(copies[0].style.transform).toContain('translateY(-');
    for (const copy of copies) {
      expect(copy.style.transform).toBe(copies[0].style.transform);
      expect(copy.parentElement!.style.transform).toBe('');
    }
    expect(measure).toHaveBeenCalledTimes(1);
    pointer('pointerleave');
    vi.advanceTimersByTime(1000);
    expect(copies[0].style.transform).toBe('');
    expect(copies[0].style.willChange).toBe('');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('drops cancelled gestures and out-and-back drags, then blooms once on a pen tap', () => {
    cleanup = mountTextFx();
    pointer('pointerdown', 'touch');
    pointer('pointermove', 'touch', 12);
    pointer('pointerup', 'touch');
    pointer('pointerdown', 'touch');
    pointer('pointercancel', 'touch');
    pointer('pointerup', 'touch');
    vi.advanceTimersByTime(50);
    expect(animate).not.toHaveBeenCalled();
    pointer('pointerdown', 'pen');
    pointer('pointerup', 'pen');
    vi.advanceTimersByTime(80);
    expect(animate).toHaveBeenCalledTimes(4);
    expect(copies[0].style.transform).toContain('translateY(-');
    vi.advanceTimersByTime(350);
    expect(name.querySelector<HTMLElement>('.fx-light')!.style.opacity).toBe('0');
  });

  it('propagates a touch wave outwards and cancels it on cleanup', () => {
    const title = document.querySelector('h2')!;
    cleanup = mountTextFx();
    const letters = title.querySelectorAll<HTMLElement>('[data-fx-letter]');
    vi.spyOn(letters[1], 'getBoundingClientRect').mockReturnValue(new DOMRect(48, 0, 0, 0));
    for (const type of ['pointerdown', 'pointerup']) {
      title.dispatchEvent(new PointerEvent(type, { pointerType: 'touch' }));
    }
    vi.advanceTimersByTime(80);
    expect(letters[0].style.transform).toContain('translateY(-');
    expect(letters[1].style.transform).toBe('');
    vi.advanceTimersByTime(160);
    expect(letters[1].style.transform).toContain('translateY(-');
    expect(animate).not.toHaveBeenCalled();
    cleanup();
    pointer('pointerenter');
    pointer('pointermove');
    expect(letters[1].style.transform).toBe('');
    expect(document.querySelector('.fx-light')).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('uses only a stationary light for reduced motion, including live changes', () => {
    motion.matches = true;
    cleanup = mountTextFx();
    pointer('pointerenter');
    pointer('pointermove');
    vi.advanceTimersByTime(100);
    const light = name.querySelector<HTMLElement>('.fx-light')!;
    expect(light.style.opacity).toBe('1');
    expect((light.firstChild as HTMLElement).style.transform).toBe('');
    pointer('pointerleave');
    pointer('pointerdown', 'touch');
    pointer('pointerup', 'touch');
    vi.advanceTimersByTime(100);
    expect(copies[0].style.transform).toBe('');
    expect(document.querySelector('.fx-petals')).toBeNull();
    motion.matches = false;
    motion.dispatchEvent(new Event('change'));
    pointer('pointerenter');
    pointer('pointermove');
    vi.advanceTimersByTime(100);
    expect(copies[0].style.transform).not.toBe('');
    motion.matches = true;
    motion.dispatchEvent(new Event('change'));
    expect(copies[0].style.transform).toBe('');
    expect(document.querySelector('.fx-petals')).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });
});
