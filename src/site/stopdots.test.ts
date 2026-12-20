// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { mountStopDots, type StopDots } from './stopdots';

let api: StopDots;

function mount(count = 6) {
  const nav = document.createElement('nav');
  nav.innerHTML = Array.from({ length: count }, (_, i) => `
    <a data-stop-dot="${i}" href="#stop-${i}">
      <span class="stop-dots__label">Stop ${i}</span>
    </a>`).join('');
  document.body.append(nav);
  const onSelect = vi.fn();
  api = mountStopDots(nav, { onSelect });
  return { nav, dots: [...nav.querySelectorAll('a')], onSelect };
}

afterEach(() => {
  api.destroy();
  vi.useRealTimers();
  document.body.replaceChildren();
});

function click(target: Element, options: MouseEventInit = {}) {
  const event = new MouseEvent('click', { bubbles: true, cancelable: true, ...options });
  target.dispatchEvent(event);
  return event.defaultPrevented;
}

function press(key: string) {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  document.activeElement!.dispatchEvent(event);
  return event.defaultPrevented;
}

it('marks one location and fills the path to its clamped index', () => {
  const { nav, dots } = mount();
  for (const [index, expected] of [[3, 3], [-1, 0], [6, 5]]) {
    api.setCurrent(index);
    expect(dots.filter(dot => dot.hasAttribute('aria-current'))).toEqual([dots[expected]]);
    expect(dots[expected].getAttribute('aria-current')).toBe('location');
    expect(dots.filter(dot => dot.hasAttribute('data-current'))).toEqual([dots[expected]]);
    expect(nav.style.getPropertyValue('--stop-progress')).toBe(String(expected / 5));
  }
});

it('keeps progress at zero with a single stop', () => {
  const { nav, dots } = mount(1);
  api.setCurrent(2);
  expect(dots[0].hasAttribute('data-current')).toBe(true);
  expect(nav.style.getPropertyValue('--stop-progress')).toBe('0');
});

it('replaces the previous location when the journey mounts again', () => {
  const { nav, dots, onSelect } = mount();
  api.setCurrent(3);
  api.destroy();
  api = mountStopDots(nav, { onSelect });
  api.setCurrent(1);
  expect([...nav.querySelectorAll('[aria-current], [data-current]')]).toEqual([dots[1]]);
});

it('selects on a click or Space and leaves Enter to native link activation', () => {
  const { dots, onSelect } = mount();
  expect(click(dots[2].querySelector('span')!)).toBe(true);
  dots[4].focus();
  expect(press(' ')).toBe(true);
  expect(press('Enter')).toBe(false);
  expect(onSelect.mock.calls).toEqual([[2], [4]]);
});

it('preserves modified and middle clicks', () => {
  const { dots, onSelect } = mount();
  for (const options of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }]) {
    expect(click(dots[1], options)).toBe(false);
  }
  expect(onSelect).not.toHaveBeenCalled();
});

it('moves focus without wrapping, selecting or changing the tab order', () => {
  const { dots, onSelect } = mount(2);
  dots[0].focus();
  press('ArrowUp');
  expect(document.activeElement).toBe(dots[0]);
  expect(press('ArrowDown')).toBe(true);
  expect(document.activeElement).toBe(dots[1]);
  press('ArrowDown');
  expect(document.activeElement).toBe(dots[1]);
  expect(press('ArrowUp')).toBe(true);
  expect(document.activeElement).toBe(dots[0]);
  expect(press('ArrowLeft')).toBe(false);
  expect(dots.map(dot => dot.tabIndex)).toEqual([0, 0]);
  expect(onSelect).not.toHaveBeenCalled();
});

it('announces only the latest change for 1.6 seconds, even with repeated updates', () => {
  vi.useFakeTimers();
  const { dots } = mount();
  api.setCurrent(0);
  expect(dots[0].hasAttribute('data-announce')).toBe(true);
  vi.advanceTimersByTime(800);
  api.setCurrent(1);
  expect(dots[0].hasAttribute('data-announce')).toBe(false);
  vi.advanceTimersByTime(800);
  api.setCurrent(1);
  vi.advanceTimersByTime(799);
  expect(dots[1].hasAttribute('data-announce')).toBe(true);
  vi.advanceTimersByTime(1);
  expect(dots[1].hasAttribute('data-announce')).toBe(false);
});

it('removes click and keyboard listeners and cancels announcements on destroy', () => {
  vi.useFakeTimers();
  const { dots, onSelect } = mount();
  api.setCurrent(0);
  api.destroy();
  expect(vi.getTimerCount()).toBe(0);
  expect(dots[0].hasAttribute('data-announce')).toBe(false);
  dots[0].focus();
  expect(press('ArrowDown')).toBe(false);
  expect(document.activeElement).toBe(dots[0]);
  expect(press(' ')).toBe(false);
  expect(click(dots[0])).toBe(false);
  expect(onSelect).not.toHaveBeenCalled();
});
