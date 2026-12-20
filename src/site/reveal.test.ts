import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { mountReveal, revealNow } from './reveal';

let motion: EventTarget & { matches: boolean };
let notify: (entries: Partial<IntersectionObserverEntry>[]) => void;
const unobserve = vi.fn();
const disconnect = vi.fn();

beforeEach(() => {
  motion = Object.assign(new EventTarget(), { matches: false });
  vi.stubGlobal('matchMedia', () => motion);
  vi.stubGlobal('IntersectionObserver', class {
    constructor(callback: typeof notify) { notify = callback; }
    observe = vi.fn();
    unobserve = unobserve;
    disconnect = disconnect;
  });
  document.body.innerHTML = '<p data-reveal>First</p><div data-reveal="scale">Second</div>';
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it('skips the entrance on first paint and only animates after an off-screen observation', () => {
  mountReveal();
  const [first, second] = document.body.children;
  notify([{ target: first, isIntersecting: true }, { target: second, isIntersecting: false }]);
  expect(first.getAttribute('data-revealed')).toBe('');
  expect(unobserve).toHaveBeenCalledWith(first);
  expect(second.hasAttribute('data-reveal-pending')).toBe(true);
  notify([{ target: second, isIntersecting: true }]);
  expect(second.hasAttribute('data-reveal-pending')).toBe(false);
  expect(second.getAttribute('data-revealed')).toBe('animate');
  expect(unobserve).toHaveBeenCalledWith(second);
});

it('honours a forced reveal even when an observer entry is queued', () => {
  mountReveal();
  const target = document.body.children[1];
  notify([{ target, isIntersecting: false }]);
  revealNow(target);
  notify([{ target, isIntersecting: false }]);
  expect(target.hasAttribute('data-reveal-pending')).toBe(false);
  expect(target.getAttribute('data-revealed')).toBe('');
});

it('stagger offsets are limited to direct children and capped at 600ms', () => {
  const group = document.body.children[1];
  group.setAttribute('data-reveal', 'stagger');
  group.innerHTML = '<div><span></span></div>'.repeat(12);
  mountReveal();
  const steps = [...group.querySelectorAll('div')].map(el => el.style.getPropertyValue('--reveal-step'));
  expect(steps.slice(0, 3)).toEqual(['0', '70', '140']);
  expect(steps.slice(-3)).toEqual(['600', '600', '600']);
  expect(group.querySelector('span')!.style.length).toBe(0);
});

it('reveals everything if reduced motion is enabled during scrolling', () => {
  mountReveal();
  notify([{ target: document.body.children[1], isIntersecting: false }]);
  motion.matches = true;
  motion.dispatchEvent(new Event('change'));
  expect(disconnect).toHaveBeenCalledOnce();
  expect(document.querySelector('[data-reveal-pending]')).toBeNull();
  expect(document.querySelectorAll('[data-revealed]')).toHaveLength(2);
});

it.each(['missing observer', 'reduced motion'])('starts visible with %s', condition => {
  if (condition === 'missing observer') vi.stubGlobal('IntersectionObserver', undefined);
  else motion.matches = true;
  mountReveal();
  expect(document.querySelectorAll('[data-revealed=""]')).toHaveLength(2);
});
