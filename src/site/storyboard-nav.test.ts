import { afterEach, expect, it, vi } from 'vitest';
import { mountStoryNav, type StoryApi } from './storyboard-nav';

let cleanup: (() => void) | undefined;

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  document.body.replaceChildren();
});

function mount(initial = 1, count = 3) {
  document.body.innerHTML = `
    <div data-storyboard>
      <nav class="story__nav">
        <button data-story-prev></button>
        <div class="story__dots"></div>
        <button data-story-next></button>
      </nav>
    </div>
    <button id="outside"></button>`;
  const story = document.querySelector<HTMLElement>('[data-storyboard]')!;
  const prev = story.querySelector<HTMLButtonElement>('[data-story-prev]')!;
  const next = story.querySelector<HTMLButtonElement>('[data-story-next]')!;
  const container = story.querySelector('.story__dots')!;
  const goTo = vi.fn();
  const unsubscribe = vi.fn();
  let current = initial;
  let notify: (index: number) => void;
  const api: StoryApi = {
    count,
    current: () => current,
    goTo,
    onChange(listener) {
      notify = listener;
      return unsubscribe;
    },
  };
  function change(index: number) {
    current = index;
    notify(index);
  }
  cleanup = mountStoryNav(story, api);
  const dots = [...container.querySelectorAll<HTMLButtonElement>('button.story__dot')];
  return { story, prev, next, container, dots, goTo, change, unsubscribe };
}

function press(key: string, modifiers: KeyboardEventInit = {}) {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...modifiers });
  document.activeElement!.dispatchEvent(event);
  return event.defaultPrevented;
}

it('labels each dot from one and navigates by zero-based index', () => {
  const { dots, goTo } = mount(0, 4);
  expect(dots).toHaveLength(4);
  dots.forEach((dot, index) => {
    expect(dot.type).toBe('button');
    expect(dot.getAttribute('aria-label')).toBe(`Step ${index + 1} of 4`);
    dot.click();
  });
  expect(goTo.mock.calls).toEqual([[0], [1], [2], [3]]);
});

it('marks only the current step on mount and after scrolling', () => {
  const { dots, change } = mount();
  const markers = () => dots.map(dot => dot.getAttribute('aria-current'));
  expect(markers()).toEqual([null, 'step', null]);
  change(2);
  expect(markers()).toEqual([null, null, 'step']);
});

it('keeps the end arrows focusable and ignores clicks in the blocked direction', () => {
  const { prev, next, goTo, change } = mount(0, 4);
  expect(prev.getAttribute('aria-disabled')).toBe('true');
  expect(next.getAttribute('aria-disabled')).not.toBe('true');
  expect(prev.disabled).toBe(false);
  prev.click();
  next.click();
  expect(goTo.mock.calls).toEqual([[1]]);

  next.focus();
  change(3);
  expect(document.activeElement).toBe(next);
  expect(next.disabled).toBe(false);
  expect(next.getAttribute('aria-disabled')).toBe('true');
  expect(prev.getAttribute('aria-disabled')).not.toBe('true');
  next.click();
  prev.click();
  expect(goTo.mock.calls).toEqual([[1], [2]]);
});

it('uses both horizontal arrows with focus inside an off-centre story', () => {
  const { next, goTo } = mount();
  next.focus();
  expect(press('ArrowLeft')).toBe(true);
  expect(press('ArrowRight')).toBe(true);
  expect(goTo.mock.calls).toEqual([[0], [2]]);
});

it('leaves the keys alone at the first and last steps', () => {
  const { prev, change, goTo } = mount(0);
  prev.focus();
  expect(press('ArrowLeft')).toBe(false);
  change(2);
  expect(press('ArrowRight')).toBe(false);
  expect(goTo).not.toHaveBeenCalled();
});

it('requires the viewport centre with body focus and ignores focus elsewhere', () => {
  const { story, goTo } = mount();
  const centre = window.innerHeight / 2;
  const rect = vi.spyOn(story, 'getBoundingClientRect');
  expect(document.activeElement).toBe(document.body);
  for (const [offset, handled] of [[-101, false], [-100, true], [-50, true], [0, true], [1, false]] as const) {
    rect.mockReturnValue(new DOMRect(0, centre + offset, 300, 100));
    expect(press('ArrowRight')).toBe(handled);
  }
  rect.mockReturnValue(new DOMRect(0, centre - 50, 300, 100));
  document.getElementById('outside')!.focus();
  expect(press('ArrowLeft')).toBe(false);
  expect(goTo.mock.calls).toEqual([[2], [2], [2]]);
});

it.each(['input', 'textarea', 'select', 'div'])('leaves editing keys to the focused %s', tag => {
  const { story, goTo } = mount();
  const field = document.createElement(tag);
  if (tag === 'div') field.setAttribute('contenteditable', 'true');
  field.tabIndex = 0;
  story.append(field);
  field.focus();
  expect(document.activeElement).toBe(field);
  expect(press('ArrowLeft')).toBe(false);
  expect(goTo).not.toHaveBeenCalled();
});

it('ignores shortcuts and page scrolling keys', () => {
  const { next, goTo } = mount();
  next.focus();
  for (const modifier of ['altKey', 'ctrlKey', 'metaKey']) {
    expect(press('ArrowRight', { [modifier]: true })).toBe(false);
  }
  for (const key of ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', ' ']) {
    expect(press(key)).toBe(false);
  }
  expect(goTo).not.toHaveBeenCalled();
});

it('removes the subscription, dots and all event listeners on cleanup', () => {
  const { prev, next, container, dots, goTo, unsubscribe } = mount();
  prev.focus();
  cleanup!();
  cleanup = undefined;
  expect(unsubscribe).toHaveBeenCalledOnce();
  expect(container.childElementCount).toBe(0);
  expect(press('ArrowLeft')).toBe(false);
  prev.click();
  next.click();
  dots[0].click();
  expect(goTo).not.toHaveBeenCalled();
});

it('still supports the keyboard with no controls', () => {
  const story = document.createElement('div');
  story.tabIndex = 0;
  document.body.append(story);
  const goTo = vi.fn();
  cleanup = mountStoryNav(story, { count: 2, current: () => 0, goTo, onChange: () => vi.fn() });
  story.focus();
  expect(press('ArrowRight')).toBe(true);
  expect(goTo).toHaveBeenCalledWith(1);
});
