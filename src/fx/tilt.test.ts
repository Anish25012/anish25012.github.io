import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { mountTilt } from './tilt';

const query = (matches: boolean) => Object.assign(new EventTarget(), { matches });
let mouse: ReturnType<typeof query>;
let motion: ReturnType<typeof query>;
let stop: () => void;

function picture() {
  const el = document.body.appendChild(document.createElement('figure'));
  el.setAttribute('data-tilt', '');
  el.innerHTML = '<div><span data-depth="1"></span><span data-depth="2"></span></div>';
  vi.spyOn(el, 'getBoundingClientRect').mockReturnValue(new DOMRect(20, 40, 200, 100));
  return el;
}

function pointer(el: EventTarget, type: string, options: PointerEventInit = {}) {
  el.dispatchEvent(new PointerEvent(type, {
    bubbles: true, pointerType: 'mouse', clientX: 220, clientY: 40, ...options,
  }));
}

function expectClear(el: HTMLElement) {
  for (const name of ['--tilt-x', '--tilt-y', '--glow-x', '--glow-y', '--tilt-on']) {
    expect(el.style.getPropertyValue(name)).toBe('');
  }
}

function settle() {
  vi.advanceTimersByTime(1600);
  expect(vi.getTimerCount()).toBe(0);
}

beforeEach(() => {
  vi.useFakeTimers();
  mouse = query(true);
  motion = query(false);
  vi.stubGlobal('matchMedia', (q: string) => {
    if (q === '(hover: hover) and (pointer: fine)') return mouse;
    if (q === '(prefers-reduced-motion: reduce)') return motion;
    throw new Error(`Unexpected media query ${q}`);
  });
});

afterEach(() => {
  stop();
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('does nothing without matchMedia', () => {
  vi.stubGlobal('matchMedia', undefined);
  stop = mountTilt();
  const el = picture();
  pointer(el, 'pointerover');
  expect(vi.getTimerCount()).toBe(0);
  expectClear(el);
});

it('does nothing if media changes cannot be observed', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  stop = mountTilt();
  const el = picture();
  pointer(el, 'pointermove');
  expect(vi.getTimerCount()).toBe(0);
  expectClear(el);
});

it.each(['coarse pointer', 'reduced motion'])('respects %s at mount and on change', reason => {
  const media = reason === 'coarse pointer' ? mouse : motion;
  media.matches = !media.matches;
  stop = mountTilt();
  const el = picture();
  pointer(el, 'pointermove');
  expect(vi.getTimerCount()).toBe(0);
  expectClear(el);

  media.matches = !media.matches;
  media.dispatchEvent(new Event('change'));
  pointer(el, 'pointerover');
  vi.advanceTimersToNextFrame();
  expect(Number(el.style.getPropertyValue('--tilt-on'))).toBeGreaterThan(0);
  media.matches = !media.matches;
  media.dispatchEvent(new Event('change'));
  expectClear(el);
  expect(vi.getTimerCount()).toBe(0);
});

it('ignores touch and pen input', () => {
  stop = mountTilt();
  const el = picture();
  for (const pointerType of ['touch', 'pen']) {
    pointer(el, 'pointerover', { pointerType });
    pointer(el, 'pointermove', { pointerType });
  }
  expect(vi.getTimerCount()).toBe(0);
  expectClear(el);
});

it('eases towards the top right of a new illustration and stops at rest', () => {
  stop = mountTilt();
  const el = picture();
  pointer(el.querySelector('span')!, 'pointerover');
  vi.advanceTimersToNextFrame();
  expect(Number(el.style.getPropertyValue('--tilt-on'))).toBeCloseTo(0.12);
  expect(Number(el.style.getPropertyValue('--tilt-x'))).toBeCloseTo(0.6);
  expect(Number(el.style.getPropertyValue('--tilt-y'))).toBeCloseTo(0.6);
  settle();
  expect(el.style.getPropertyValue('--tilt-on')).toBe('1');
  expect(el.style.getPropertyValue('--tilt-x')).toBe('5');
  expect(el.style.getPropertyValue('--tilt-y')).toBe('5');
  expect(el.style.getPropertyValue('--glow-x')).toBe('100%');
  expect(el.style.getPropertyValue('--glow-y')).toBe('0%');
});

it('measures once per frame and clamps the latest position to the edges', () => {
  stop = mountTilt();
  const el = picture();
  pointer(el, 'pointerover');
  pointer(el, 'pointermove', { clientX: 120 });
  pointer(el, 'pointermove', { clientX: 0, clientY: 160 });
  expect(el.getBoundingClientRect).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(1);
  vi.advanceTimersToNextFrame();
  expect(el.getBoundingClientRect).toHaveBeenCalledOnce();
  settle();
  expect(el.style.getPropertyValue('--tilt-x')).toBe('-5');
  expect(el.style.getPropertyValue('--tilt-y')).toBe('-5');
  expect(el.style.getPropertyValue('--glow-x')).toBe('0%');
  expect(el.style.getPropertyValue('--glow-y')).toBe('100%');
});

it('stays active between layers and eases back on leaving the figure', () => {
  stop = mountTilt();
  const el = picture();
  const [first, second] = el.querySelectorAll('span');
  pointer(first, 'pointermove');
  settle();
  pointer(first, 'pointerout', { relatedTarget: second });
  pointer(second, 'pointerout', { pointerType: 'touch' });
  settle();
  expect(el.style.getPropertyValue('--tilt-on')).toBe('1');
  pointer(second, 'pointerout', { relatedTarget: document.body });
  vi.advanceTimersToNextFrame();
  expect(Number(el.style.getPropertyValue('--tilt-on'))).toBeCloseTo(0.88);
  expect(Number(el.style.getPropertyValue('--tilt-y'))).toBeCloseTo(4.4);
  expect(el.style.getPropertyValue('--glow-x')).toBe('94%');
  settle();
  expectClear(el);
});

it('shares one loop when switching figures and clears both on cleanup', () => {
  stop = mountTilt();
  const first = picture();
  const second = picture();
  first.style.color = 'red';
  pointer(first, 'pointerover');
  settle();
  pointer(second, 'pointermove');
  vi.advanceTimersToNextFrame();
  expect(Number(first.style.getPropertyValue('--tilt-on'))).toBeCloseTo(0.88);
  expect(Number(second.style.getPropertyValue('--tilt-on'))).toBeCloseTo(0.12);
  expect(vi.getTimerCount()).toBe(1);
  stop();
  expectClear(first);
  expectClear(second);
  expect(first.style.color).toBe('red');
  pointer(first, 'pointerover');
  pointer(second, 'pointermove');
  expect(vi.getTimerCount()).toBe(0);
});

it('handles a non-bubbling leave and resumes smoothly on re-entry', () => {
  stop = mountTilt();
  const el = picture();
  pointer(el, 'pointerover');
  settle();
  pointer(el, 'pointerleave', { bubbles: false });
  vi.advanceTimersToNextFrame();
  expect(Number(el.style.getPropertyValue('--tilt-on'))).toBeCloseTo(0.88);
  pointer(el, 'pointerover');
  vi.advanceTimersToNextFrame();
  expect(Number(el.style.getPropertyValue('--tilt-on'))).toBeGreaterThan(0.88);
  settle();
  expect(el.style.getPropertyValue('--tilt-on')).toBe('1');
});
