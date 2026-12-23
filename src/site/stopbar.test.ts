// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { mountStopBar, type StopBar } from './stopbar';

let bar: StopBar;

function mount(indices = [1, 2, 3, 4, 5]) {
  const nav = document.createElement('nav');
  nav.innerHTML = `<ol>${indices.map(index =>
    `<li><a href="#stop-${index}" data-stop-bar-item="${index}">Stop ${index}</a></li>`,
  ).join('')}</ol>`;
  document.body.append(nav);
  const onSelect = vi.fn();
  bar = mountStopBar(nav, { onSelect });
  return { nav, links: [...nav.querySelectorAll('a')], onSelect };
}

afterEach(() => {
  bar.destroy();
  document.body.replaceChildren();
});

function click(link: HTMLAnchorElement, init: MouseEventInit = {}) {
  const event = new MouseEvent('click', { bubbles: true, cancelable: true, ...init });
  link.dispatchEvent(event);
  return event.defaultPrevented;
}

function press(key: string, init: KeyboardEventInit = {}) {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
  document.activeElement!.dispatchEvent(event);
  return event.defaultPrevented;
}

it('intercepts plain clicks and selects by journey index, leaving arrival to the controller', () => {
  const { links, onSelect, nav } = mount([1, 4]);
  expect(click(links[1])).toBe(true);
  expect(onSelect.mock.calls).toEqual([[4]]);
  expect(nav.querySelector('[data-current]')).toBeNull();
  bar.setCurrent(4);
  expect(links[1].getAttribute('aria-current')).toBe('step');
});

it('leaves modified and non-primary clicks to the browser', () => {
  const { links, onSelect } = mount();
  for (const init of [
    { ctrlKey: true }, { metaKey: true }, { altKey: true }, { shiftKey: true }, { button: 1 }, { button: 2 },
  ]) {
    expect(click(links[0], init)).toBe(false);
  }
  expect(onSelect).not.toHaveBeenCalled();
});

it('runs the stroke to the end of the current name\'s column, as the page gives it, without measuring', () => {
  const { nav, links } = mount();
  const ends = ['0.2', '0.42', '0.58', '0.78', '1.0000'];
  links.forEach((link, i) => { link.dataset.stopBarEnd = ends[i]; });
  const measured = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get');
  for (const index of [2, 5, 1, 0]) {
    bar.setCurrent(index);
    expect(nav.style.getPropertyValue('--progress')).toBe(index ? String(Number(ends[index - 1])) : '0');
  }
  expect(measured).not.toHaveBeenCalled();
  // (A share that makes no sense falls back to equal columns.)
  links[2].dataset.stopBarEnd = '7';
  bar.setCurrent(3);
  expect(nav.style.getPropertyValue('--progress')).toBe(String(3 / 5));
});

it('fills the strip to exactly one current step and clears it on return to the hero', () => {
  const { nav, links } = mount();
  expect(nav.style.getPropertyValue('--progress')).toBe('0');
  for (const index of [1, 3, 5, 2, 0]) {
    bar.setCurrent(index);
    const expected = index ? [links[index - 1]] : [];
    expect([...nav.querySelectorAll('[aria-current]')]).toEqual(expected);
    if (index) expect(links[index - 1].getAttribute('aria-current')).toBe('step');
    expect([...nav.querySelectorAll('[data-current]')]).toEqual(expected);
    expect(nav.style.getPropertyValue('--progress')).toBe(String(index / 5));
  }
});

it('moves focus within the bar without selecting or changing the tab order', () => {
  const { links, onSelect } = mount();
  links[1].focus();
  for (const [key, target] of [
    ['ArrowRight', 2], ['ArrowLeft', 1], ['End', 4], ['ArrowRight', 4], ['Home', 0], ['ArrowLeft', 0],
  ] as const) {
    expect(press(key)).toBe(true);
    expect(document.activeElement).toBe(links[target]);
  }
  expect(press('Tab')).toBe(false);
  expect(links.every(link => link.tabIndex === 0)).toBe(true);
  expect(onSelect).not.toHaveBeenCalled();
});

it('selects once on Space and allows native Enter activation', () => {
  const { links, onSelect } = mount();
  links[2].focus();
  expect(press(' ')).toBe(true);
  expect(press(' ', { repeat: true })).toBe(true);
  expect(press('Enter')).toBe(false);
  expect(onSelect.mock.calls).toEqual([[3]]);
});

it('removes click and keyboard listeners on destroy', () => {
  const { links, onSelect } = mount();
  bar.destroy();
  links[0].focus();
  expect(press('ArrowRight')).toBe(false);
  expect(document.activeElement).toBe(links[0]);
  expect(press(' ')).toBe(false);
  expect(click(links[0])).toBe(false);
  expect(onSelect).not.toHaveBeenCalled();
});
