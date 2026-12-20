// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { mountByobu, type Byobu } from './byobu';

let screen: Byobu;
afterEach(() => {
  screen.destroy();
  document.body.replaceChildren();
  document.documentElement.removeAttribute('data-stops');
});

function setup(stops = true) {
  document.documentElement.toggleAttribute('data-stops', stops);
  const el = document.createElement('div');
  el.innerHTML = `
    <div class="byobu__stage">
      <div class="byobu__panels" tabindex="0">
        <section data-byobu-panel><a href="#demo"><span>Link</span></a><button>Play</button><input></section>
        <section data-byobu-panel>Walkthrough</section>
        <section data-byobu-panel data-demo>Demo</section>
      </div>
    </div>
    <button data-byobu-prev>Previous</button>
    <span data-byobu-count></span>
    <button data-byobu-next>Next</button>`;
  document.body.append(el);
  const panels = [...el.querySelectorAll<HTMLElement>('section')];
  const strip = el.querySelector<HTMLElement>('.byobu__panels')!;
  const previous = el.querySelector<HTMLButtonElement>('[data-byobu-prev]')!;
  const next = el.querySelector<HTMLButtonElement>('[data-byobu-next]')!;
  const count = el.querySelector('[data-byobu-count]')!;
  const onChange = vi.fn();
  const active = () => panels.filter(p => p.hasAttribute('data-active'));
  const inert = () => panels.filter(p => p.hasAttribute('inert'));
  screen = mountByobu(el, { onChange });
  return { el, panels, strip, previous, next, count, active, inert, onChange };
}

it('keeps just the current panel active and reachable throughout navigation', () => {
  const { panels, previous, next, count, active, inert, onChange } = setup();
  expect(screen.count).toBe(3);
  expect(screen.index).toBe(0);
  expect(active()).toEqual([panels[0]]);
  expect(inert()).toEqual(panels.slice(1));
  expect(count.textContent).toBe('1 / 3');
  expect(previous.disabled).toBe(true);
  expect(next.disabled).toBe(false);
  expect(screen.prev()).toBe(false);
  expect(screen.next()).toBe(true);
  expect(screen.index).toBe(1);
  expect(previous.disabled).toBe(false);
  expect(screen.prev()).toBe(true);
  screen.go(30);
  expect(screen.index).toBe(2);
  expect(active()).toEqual([panels[2]]);
  expect(inert()).toEqual(panels.slice(0, 2));
  expect(count.textContent).toBe('3 / 3');
  expect(next.disabled).toBe(true);
  expect(screen.next()).toBe(false);
  screen.go(2);
  screen.go(-5);
  expect(screen.index).toBe(0);
  expect(onChange.mock.calls).toEqual([[0, 3], [1, 3], [0, 3], [2, 3], [0, 3]]);
});

it('moves with buttons and handles arrows only within the screen when there is a destination', () => {
  const { panels, strip, previous, next } = setup();
  next.click();
  expect(screen.index).toBe(1);
  previous.click();
  const arrow = (key: string) => !document.activeElement!.dispatchEvent(
    new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
  );
  expect(arrow('ArrowRight')).toBe(false);
  panels[0].querySelector('a')!.focus();
  expect(arrow('ArrowLeft')).toBe(false);
  expect(arrow('ArrowRight')).toBe(true);
  expect(document.activeElement).toBe(strip);
  expect(screen.index).toBe(1);
  expect(arrow('ArrowDown')).toBe(false);
  expect(arrow('ArrowLeft')).toBe(true);
  expect(screen.index).toBe(0);
});

it('advances on a panel, targets a folded leaf and leaves interactive elements alone', () => {
  const { panels, strip } = setup();
  for (const target of panels[0].querySelectorAll<HTMLElement>('span, button, input')) target.click();
  expect(screen.index).toBe(0);
  panels[0].click();
  expect(screen.index).toBe(1);
  panels[0].click();
  expect(screen.index).toBe(0);
  panels[2].getBoundingClientRect = () => new DOMRect(400, 0, 60, 600);
  strip.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 425, clientY: 80 }));
  expect(screen.index).toBe(2);
});

function swipe(target: HTMLElement, dx: number, dy: number, pointerType = 'touch', duration = 200) {
  for (const type of ['pointerdown', 'pointermove', 'pointerup']) {
    const down = type === 'pointerdown';
    const event = new PointerEvent(type, {
      pointerType, bubbles: true, cancelable: true, clientX: down ? 0 : dx, clientY: down ? 0 : dy,
    });
    Object.defineProperty(event, 'timeStamp', { value: down ? 0 : duration });
    target.dispatchEvent(event);
    if (type === 'pointermove') expect(event.defaultPrevented).toBe(false);
  }
}

it('recognises quick horizontal touch and pen swipes once, leaving vertical panning alone', () => {
  const { panels } = setup();
  swipe(panels[0], -40, 0);
  swipe(panels[0], -60, 40);
  swipe(panels[0], -55, 160);
  swipe(panels[0], -90, 0, 'mouse');
  swipe(panels[0], -90, 0, 'touch', 601);
  expect(screen.index).toBe(0);
  swipe(panels[0], -80, 12);
  panels[0].dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
  expect(screen.index).toBe(1);
  swipe(panels[1], 80, 0, 'pen');
  expect(screen.index).toBe(0);
});

it('clamps the CSS opening amount', () => {
  const { el } = setup();
  for (const [input, expected] of [[-1, '0'], [0.35, '0.35'], [3, '1']] as const) {
    screen.setOpen(input);
    expect(el.style.getPropertyValue('--byobu-open')).toBe(expected);
  }
});

it('scrolls the readable strip and follows the most visible panel without scrolling it again', () => {
  const { panels, strip, next, previous, inert, active } = setup(false);
  expect(inert()).toEqual([]);
  strip.getBoundingClientRect = () => new DOMRect(0, 0, 300, 500);
  panels.forEach((panel, i) => {
    panel.scrollIntoView = vi.fn();
    panel.getBoundingClientRect = () => new DOMRect(i * 300 - strip.scrollLeft, 0, 300, 500);
  });
  next.click();
  expect(panels[1].scrollIntoView).toHaveBeenCalledWith({ inline: 'start', block: 'nearest' });
  previous.click();
  expect(panels[0].scrollIntoView).toHaveBeenCalledOnce();
  strip.scrollLeft = 485;
  strip.dispatchEvent(new Event('scroll'));
  expect(active()).toEqual([panels[2]]);
  expect(panels[2].scrollIntoView).not.toHaveBeenCalled();
  expect(inert()).toEqual([]);
});

it('preserves the selected panel across live changes to the stop controller', async () => {
  const { panels, strip, inert, active, onChange } = setup();
  screen.next();
  Object.defineProperty(panels[1], 'offsetLeft', { value: 300 });
  panels[1].scrollIntoView = vi.fn();
  document.documentElement.removeAttribute('data-stops');
  await Promise.resolve();
  expect(inert()).toEqual([]);
  expect(strip.scrollLeft).toBe(300);
  expect(panels[1].scrollIntoView).not.toHaveBeenCalled();
  document.documentElement.setAttribute('data-stops', '');
  await Promise.resolve();
  expect(active()).toEqual([panels[1]]);
  expect(strip.scrollLeft).toBe(0);
  expect(inert()).toEqual([panels[0], panels[2]]);
  expect(onChange).toHaveBeenCalledTimes(2);
});

it('stops following the strip on destroy', () => {
  const { panels, strip } = setup(false);
  strip.getBoundingClientRect = () => new DOMRect(0, 0, 300, 500);
  panels[1].getBoundingClientRect = () => new DOMRect(0, 0, 300, 500);
  screen.destroy();
  strip.dispatchEvent(new Event('scroll'));
  expect(screen.index).toBe(0);
});

it('disconnects input and mode changes on destroy', async () => {
  const { panels, strip, next, previous, inert, onChange } = setup();
  screen.next();
  screen.destroy();
  previous.click();
  next.click();
  panels[1].click();
  swipe(panels[1], -120, 0);
  strip.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  document.documentElement.removeAttribute('data-stops');
  await Promise.resolve();
  expect(inert()).toHaveLength(2);
  expect(onChange).toHaveBeenCalledTimes(2);
});
