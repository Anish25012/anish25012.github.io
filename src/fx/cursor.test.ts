import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { mountCursor } from './cursor';

const query = (matches: boolean) => Object.assign(new EventTarget(), { matches });
let mouse: ReturnType<typeof query>;
let motion: ReturnType<typeof query>;
let stop: () => void;
const cancel = vi.fn();
const animate = vi.fn(() => ({ cancel }));

function move(x: number, el: Element = document.body, pointerType = 'mouse') {
  const event = new PointerEvent('pointermove', {
    pointerType, clientX: x, clientY: 50, bubbles: true, cancelable: true,
  });
  Object.defineProperty(event, 'timeStamp', { value: performance.now() });
  el.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(false);
}

beforeEach(() => {
  vi.useFakeTimers();
  mouse = query(true);
  motion = query(false);
  vi.stubGlobal('matchMedia', (q: string) => q === '(hover: hover) and (pointer: fine)' ? mouse : motion);
  Object.defineProperty(Element.prototype, 'animate', { value: animate, configurable: true });
  stop = mountCursor();
});

afterEach(() => {
  stop();
  document.body.replaceChildren();
  Reflect.deleteProperty(Element.prototype, 'animate');
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('requires both a fine hover pointer and a mouse, including live changes', () => {
  move(10, document.body, 'touch');
  move(20, document.body, 'pen');
  expect(document.querySelector('.lantern')).toBeNull();
  move(30);
  expect(document.body.hasAttribute('data-lantern')).toBe(true);
  mouse.matches = false;
  mouse.dispatchEvent(new Event('change'));
  move(40);
  expect(document.querySelector('.lantern')).toBeNull();
  expect(document.body.hasAttribute('data-lantern')).toBe(false);
  mouse.matches = true;
  mouse.dispatchEvent(new Event('change'));
  move(50);
  expect(document.querySelector('.lantern')).toBeTruthy();
});

it('preserves native cursors for descendants, bare text and selectable areas', () => {
  document.body.innerHTML = `
    <button><span></span></button><div data-fx><i></i></div><p></p>
    <div style="user-select:text"></div><small>Credit</small><div tabindex="0"></div>`;
  move(0);
  move(40);
  expect(animate).toHaveBeenCalledOnce();
  for (const el of document.querySelectorAll('button span, i, p, div[style]:not(.lantern *), small, [tabindex]')) {
    move(100, el);
    move(200, el);
    expect(document.querySelector('[data-lantern]')).toBeNull();
    expect(document.querySelector('.lantern--dim')).toBeTruthy();
  }
  expect(cancel).toHaveBeenCalledOnce();
  expect(animate).toHaveBeenCalledOnce();
});

it('ignores slow moves, reuses eight petals and stops requesting frames at rest', () => {
  move(0);
  vi.advanceTimersByTime(100);
  move(5);
  expect(animate).not.toHaveBeenCalled();
  for (let i = 1; i <= 12; i++) {
    vi.advanceTimersByTime(100);
    move(i * 100);
  }
  expect(animate).toHaveBeenCalledTimes(12);
  expect(document.querySelectorAll('.lantern span')).toHaveLength(8);
  const light = document.querySelector<HTMLElement>('.lantern > div')!;
  vi.advanceTimersByTime(20);
  expect(light.style.transform).not.toContain('1200px');
  vi.advanceTimersByTime(1000);
  expect(light.style.transform).toBe('translate3d(1200px, 50px, 0px)');
  expect(vi.getTimerCount()).toBe(0);
});

it('snaps to the pointer and cancels the trail when motion is reduced', () => {
  move(0);
  move(100);
  motion.matches = true;
  motion.dispatchEvent(new Event('change'));
  expect(cancel).toHaveBeenCalledOnce();
  vi.advanceTimersByTime(110);
  move(250);
  expect(animate).toHaveBeenCalledOnce();
  expect(document.querySelector<HTMLElement>('.lantern > div')!.style.transform)
    .toBe('translate3d(250px, 50px, 0px)');
  expect(vi.getTimerCount()).toBe(0);
});

it.each(['pointerleave', 'visibilitychange', 'pointercancel'])('clears all effects on %s', type => {
  move(0);
  move(100);
  document.dispatchEvent(new Event(type));
  expect(document.querySelector('.lantern, [data-lantern]')).toBeNull();
  expect(cancel).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});
