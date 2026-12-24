// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mountBook } from './book';
import { mountStops, stopBeingRead } from './stops';
import { forgetMoves } from './moved';

vi.mock('./petaltitle', () => ({
  mountPetalTitle: () => ({ reset: vi.fn(), play: vi.fn() }),
}));
vi.mock('./book', () => ({ mountBook: vi.fn() }));

function screen() {
  return {
    index: 0, count: 3, go: vi.fn(), setOpen: vi.fn(), destroy: vi.fn(),
    next: vi.fn(() => true), prev: vi.fn(() => true),
  };
}

function stop(id: string, station: number, tag = 'section') {
  return `
    <${tag} id="${id}" data-stop data-station="${station}">
      <div data-stop-title><header data-chapter><h2 id="${id}-t">${id.toUpperCase()}</h2></header></div>
      <div data-stop-anchor>${station <= 2 ? '<div data-book></div>' : ''}</div>
    </${tag}>`;
}

function element(selector: string) {
  return document.querySelector<HTMLElement>(selector)!;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) =>
    window.setTimeout(() => callback(performance.now()), 16));
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  document.body.innerHTML = `
    <header class="site-header"><nav class="site-header__nav"><a href="#projects">Projects</a><a href="#skills">Skills</a><a href="#contact">Contact</a></nav></header>
    <section data-hero><h1>Hero</h1></section>
    <main>
      <div id="projects">${stop('a', 1)}${stop('b', 2)}</div>
      ${stop('skills', 4)}
    </main>
    ${stop('contact', 5, 'footer')}
    <nav data-stop-bar>
      ${['a', 'b', 'skills', 'contact'].map((id, i) =>
        `<a href="#${id}" data-stop-bar-item="${i + 1}">${id}</a>`).join('')}
    </nav>`;

  // mountStops has no destroy method. Detach its global listeners between fixtures.
  const windowListeners = vi.spyOn(globalThis, 'addEventListener');
  const documentListeners = vi.spyOn(document, 'addEventListener');
  return () => {
    for (const [type, listener, options] of windowListeners.mock.calls) {
      removeEventListener(type, listener, options);
    }
    for (const [type, listener, options] of documentListeners.mock.calls) {
      document.removeEventListener(type, listener, options);
    }
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    document.body.replaceChildren();
    delete document.documentElement.dataset.stops;
    delete document.documentElement.dataset.at;
    history.replaceState(null, '', '/');
    forgetMoves();
  };
});

function mount(reducedMotion = false) {
  const a = screen();
  const b = screen();
  vi.mocked(mountBook).mockReset().mockReturnValueOnce(a).mockReturnValueOnce(b);
  const travel = vi.fn(() => 1000);
  const stops = mountStops(element('[data-hero]'), { travel }, {
    reducedMotion: () => reducedMotion,
    night: () => false,
  });
  return { stops, travel, a, b };
}

it('starts at the hero with the site header hidden', () => {
  const { stops, travel } = mount();
  expect(document.documentElement.hasAttribute('data-stops')).toBe(true);
  expect(stops.count).toBe(5);
  expect(stops.index).toBe(0);
  expect(element('[data-hero]').hasAttribute('data-current')).toBe(true);
  expect(element('.site-header').hasAttribute('data-hidden')).toBe(true);
  expect(travel).not.toHaveBeenCalled();
});

it('leaves the hero\'s data-ready to the stage: the stills fade only at the first 3D frame', () => {
  const { stops } = mount();
  const hero = element('[data-hero]');
  expect(hero.hasAttribute('data-ready')).toBe(false);
  stops.go(1, 'instant');
  expect(element('#a').hasAttribute('data-ready')).toBe(true);
  stops.go(0, 'instant');
  expect(hero.hasAttribute('data-ready')).toBe(false);
});

it('lights the header link for the section of the current stop', () => {
  const { stops } = mount();
  const current = () => [...document.querySelectorAll('.site-header__nav a')]
    .filter((a) => a.getAttribute('aria-current') === 'location').map((a) => a.textContent);
  expect(current()).toEqual([]);
  stops.go(2, 'instant');
  expect(current()).toEqual(['Projects']);
  stops.go(3, 'instant');
  expect(current()).toEqual(['Skills']);
  stops.go(4, 'instant');
  expect(current()).toEqual(['Contact']);
  expect(element('.site-header__nav a[href="#contact"]').hasAttribute('data-current')).toBe(true);
  stops.go(0, 'instant');
  expect(current()).toEqual([]);
});

it('marks the destination immediately, shows it at 62% of the flight and hides it on departure', () => {
  const { stops, travel } = mount();
  const a = element('#a');
  const historyLength = history.length;
  stops.go(1);
  expect(travel).toHaveBeenCalledExactlyOnceWith(0, 1, 'flight');
  expect(stops.index).toBe(1);
  expect(a.hasAttribute('data-current')).toBe(true);
  expect(element('[data-hero]').hasAttribute('data-current')).toBe(false);
  expect(element('[data-stop-bar-item="1"]').getAttribute('aria-current')).toBe('step');
  expect(element('[data-stop-bar-item="2"]').hasAttribute('aria-current')).toBe(false);
  expect(location.hash).toBe('#a');
  expect(history.length).toBe(historyLength);
  expect(element('.site-header').hasAttribute('data-hidden')).toBe(false);

  vi.advanceTimersByTime(619);
  expect(a.hasAttribute('data-shown')).toBe(false);
  vi.advanceTimersByTime(1);
  expect(a.hasAttribute('data-shown')).toBe(true);
  vi.advanceTimersByTime(380);
  stops.go(2);
  expect(a.hasAttribute('data-shown')).toBe(false);
  expect(a.hasAttribute('data-current')).toBe(false);
});

it('retargets a flight from its destination and cancels the old arrival', () => {
  const { stops, travel } = mount();
  stops.go(1);
  vi.advanceTimersByTime(200);
  stops.go(2);
  expect(travel.mock.calls).toEqual([[0, 1, 'flight'], [1, 2, 'flight']]);
  expect(stops.index).toBe(2);
  vi.advanceTimersByTime(420);
  expect(document.querySelector('[data-shown]')).toBeNull();
  vi.advanceTimersByTime(200);
  expect(element('[data-shown]')).toBe(element('#b'));
});

describe('departure from a visible project', () => {
  function leaveProject(retarget: boolean) {
    const { stops } = mount();
    const world = {
      setPlace: vi.fn(),
      anchor: () => null,
      project: vi.fn(),
    };
    stops.go(1);
    vi.advanceTimersByTime(2000);
    stops.update(world, performance.now());
    expect(world.setPlace).toHaveBeenCalledWith(0, 1);
    world.setPlace.mockClear();

    stops.go(2);
    vi.advanceTimersByTime(100);
    if (retarget) stops.go(3);
    vi.advanceTimersByTime(1000);
    stops.update(world, performance.now());
    return world.setPlace;
  }

  it('extinguishes the first lantern after leaving for the second project', () => {
    expect(leaveProject(false)).toHaveBeenCalledWith(0, 0);
  });

  // A new move during the flight must not cancel the clean-up of the stop being left.
  it('extinguishes the first lantern even when retargeting to skills during the fade', () => {
    expect(leaveProject(true)).toHaveBeenCalledWith(0, 0);
  });
});

it('ignores the current stop both during and after a flight', () => {
  const { stops, travel } = mount();
  stops.go(1);
  vi.advanceTimersByTime(300);
  stops.go(1);
  vi.advanceTimersByTime(320);
  expect(element('#a').hasAttribute('data-shown')).toBe(true);
  vi.advanceTimersByTime(380);
  stops.go(1);
  expect(travel).toHaveBeenCalledExactlyOnceWith(0, 1, 'flight');
});

it('uses calm travel and shows the stop halfway through with reduced motion', () => {
  const { stops, travel } = mount(true);
  stops.go(1);
  expect(travel).toHaveBeenCalledExactlyOnceWith(0, 1, 'calm');
  vi.advanceTimersByTime(499);
  expect(element('#a').hasAttribute('data-shown')).toBe(false);
  vi.advanceTimersByTime(1);
  expect(element('#a').hasAttribute('data-shown')).toBe(true);
});

it('opens the book and brings in the plaques of a stop that is arriving when reduced motion is switched on', () => {
  let calm = false;
  const a = screen();
  const b = screen();
  vi.mocked(mountBook).mockReset().mockReturnValueOnce(a).mockReturnValueOnce(b);
  element('#skills [data-stop-anchor]').innerHTML = '<div data-ema></div>';
  const stops = mountStops(element('[data-hero]'), { travel: () => 1000 }, { reducedMotion: () => calm, night: () => false });
  const world = { setPlace: vi.fn(), anchor: () => null, project: vi.fn() };

  // A book: shown at 62% of the flight, its cover still down (the opening waits a moment).
  stops.go(1);
  vi.advanceTimersByTime(700);
  expect(element('#a').hasAttribute('data-shown')).toBe(true);
  stops.update(world, performance.now());
  expect(a.setOpen).toHaveBeenLastCalledWith(0);
  calm = true;
  stops.update(world, performance.now());
  expect(a.setOpen).toHaveBeenLastCalledWith(1);

  // The plaques of the skills stop: part of the way in, then all there.
  calm = false;
  stops.go(3, 'flight');
  vi.advanceTimersByTime(700);
  expect(element('#skills').hasAttribute('data-shown')).toBe(true);
  stops.update(world, performance.now());
  const plaques = element('#skills [data-ema]');
  expect(Number(plaques.style.getPropertyValue('--arrive'))).toBeLessThan(1);
  calm = true;
  stops.update(world, performance.now());
  expect(plaques.style.getPropertyValue('--arrive')).toBe('1');
});

it('does not play an arrival a second time when reduced motion is switched off again', () => {
  let calm = true;
  const a = screen();
  const b = screen();
  vi.mocked(mountBook).mockReset().mockReturnValueOnce(a).mockReturnValueOnce(b);
  element('#skills [data-stop-anchor]').innerHTML = '<div data-ema></div>';
  const stops = mountStops(element('[data-hero]'), { travel: () => 1000 }, { reducedMotion: () => calm, night: () => false });
  const world = { setPlace: vi.fn(), anchor: () => null, project: vi.fn() };

  // A book, all there the moment it shows; then reduced motion goes off, 100 ms later.
  stops.go(1);
  vi.advanceTimersByTime(600);
  expect(element('#a').hasAttribute('data-shown')).toBe(true);
  stops.update(world, performance.now());
  expect(a.setOpen).toHaveBeenLastCalledWith(1);
  calm = false;
  stops.update(world, performance.now());
  expect(a.setOpen).toHaveBeenLastCalledWith(1);
  vi.advanceTimersByTime(500);
  stops.update(world, performance.now());
  expect(a.setOpen).toHaveBeenLastCalledWith(1);

  // The same for plaques. (Switched on part of the way in, then off again.)
  stops.go(3, 'flight');
  vi.advanceTimersByTime(700);
  expect(element('#skills').hasAttribute('data-shown')).toBe(true);
  const plaques = element('#skills [data-ema]');
  stops.update(world, performance.now());
  expect(Number(plaques.style.getPropertyValue('--arrive'))).toBeLessThan(1);
  calm = true;
  stops.update(world, performance.now());
  calm = false;
  stops.update(world, performance.now());
  expect(plaques.style.getPropertyValue('--arrive')).toBe('1');

  // A new arrival starts from the beginning again. Coming back once the stop left has
  // been cleared away (430 ms after leaving it):
  stops.go(1, 'flight');
  vi.advanceTimersByTime(700);
  expect(element('#a').hasAttribute('data-shown')).toBe(true);
  a.setOpen.mockClear();
  stops.update(world, performance.now());
  expect(a.setOpen).toHaveBeenLastCalledWith(0);
  vi.advanceTimersByTime(2000);
  stops.update(world, performance.now());
  expect(a.setOpen).toHaveBeenLastCalledWith(1);

  // And coming back before that, when the clearing away is skipped: from the beginning too.
  stops.go(2, 'flight');
  vi.advanceTimersByTime(100);
  expect(element('#a').hasAttribute('data-shown')).toBe(false);
  stops.go(1, 'flight');
  vi.advanceTimersByTime(700);
  expect(element('#a').hasAttribute('data-shown')).toBe(true);
  expect(element('#b').hasAttribute('data-shown')).toBe(false);
  a.setOpen.mockClear();
  stops.update(world, performance.now());
  expect(a.setOpen).toHaveBeenCalledExactlyOnceWith(0);
});

it('returns only the shown title and anchor rectangles, excluding departing and pending stops', () => {
  const { stops } = mount();
  const title = new DOMRect(10, 20, 150, 40);
  const anchor = new DOMRect(200, 80, 300, 240);
  vi.spyOn(element('#a [data-chapter]'), 'getBoundingClientRect').mockReturnValue(title);
  vi.spyOn(element('#a [data-stop-anchor]'), 'getBoundingClientRect').mockReturnValue(anchor);
  stops.go(1);
  expect(stops.textRects()).toEqual([]);
  vi.advanceTimersByTime(620);
  const rects = stops.textRects();
  expect(rects).toHaveLength(2);
  expect(rects).toContain(title);
  expect(rects).toContain(anchor);
  stops.go(2);
  expect(stops.textRects()).toEqual([]);
});

describe('keyboard navigation', () => {
  function press(key: string, options: KeyboardEventInit = {}, target = document.body) {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options });
    target.dispatchEvent(event);
    return event.defaultPrevented;
  }

  it.each([
    { keys: 'PageDown and PageUp', forward: 'PageDown', back: 'PageUp' },
    { keys: 'ArrowDown and ArrowUp', forward: 'ArrowDown', back: 'ArrowUp' },
    { keys: 'Space and Shift+Space', forward: ' ', back: ' ' },
  ])('moves forward and back with $keys', ({ forward, back }) => {
    const { travel } = mount();
    expect(press(forward)).toBe(true);
    expect(press(back, { shiftKey: back === ' ' })).toBe(true);
    expect(travel.mock.calls).toEqual([[0, 1, 'flight'], [1, 0, 'flight']]);
  });

  it('jumps to contact with End and returns to the hero with Home', () => {
    const { travel } = mount();
    expect(press('End')).toBe(true);
    expect(location.hash).toBe('#contact');
    expect(press('Home')).toBe(true);
    expect(travel.mock.calls).toEqual([[0, 4, 'flight'], [4, 0, 'flight']]);
    expect(location.hash).toBe('');
  });

  it('leaves modified keys, input editing and Space on buttons to the browser', () => {
    const { travel } = mount();
    for (const modifier of [{ ctrlKey: true }, { altKey: true }, { metaKey: true }]) {
      expect(press('ArrowDown', modifier)).toBe(false);
    }
    const input = document.createElement('input');
    const button = document.createElement('button');
    document.body.append(input, button);
    expect(press('PageDown', {}, input)).toBe(false);
    expect(press(' ', {}, button)).toBe(false);
    expect(travel).not.toHaveBeenCalled();
  });

  it('routes horizontal arrows to the current project book only', () => {
    const { stops, travel, a, b } = mount();
    stops.go(2);
    expect(press('ArrowRight')).toBe(true);
    expect(b.next).toHaveBeenCalledOnce();
    expect(b.prev).not.toHaveBeenCalled();
    expect(press('ArrowLeft')).toBe(true);
    expect(b.prev).toHaveBeenCalledOnce();
    expect(a.next).not.toHaveBeenCalled();
    expect(a.prev).not.toHaveBeenCalled();
    expect(travel).toHaveBeenCalledExactlyOnceWith(0, 2, 'flight');
  });
});

describe('wheel and touch', () => {
  it('travels just once for a decaying burst of wheel events', () => {
    const { travel } = mount();
    for (let i = 0; i < 30; i++) {
      const event = new WheelEvent('wheel', { bubbles: true, deltaY: 90 * 0.88 ** i });
      Object.defineProperty(event, 'timeStamp', { value: 100 + i * 16 });
      document.body.dispatchEvent(event);
    }
    expect(travel).toHaveBeenCalledExactlyOnceWith(0, 1, 'flight');
  });

  it('leaves the wheel to a scrollable ancestor until it reaches the bottom', () => {
    const { travel } = mount();
    const box = element('[data-hero]');
    box.style.overflowY = 'auto';
    Object.defineProperties(box, {
      scrollHeight: { value: 600 },
      clientHeight: { value: 200 },
    });
    const wheel = () => element('h1').dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: 100 }));
    box.scrollTop = 100;
    wheel();
    expect(travel).not.toHaveBeenCalled();
    box.scrollTop = 400;
    wheel();
    expect(travel).toHaveBeenCalledExactlyOnceWith(0, 1, 'flight');
  });

  it('ignores Ctrl+wheel zoom', () => {
    const { travel } = mount();
    document.body.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: 100, ctrlKey: true }));
    expect(travel).not.toHaveBeenCalled();
  });

  function swipe(dx: number, dy: number) {
    const start = { clientX: 150, clientY: 200 };
    const end = { clientX: start.clientX + dx, clientY: start.clientY + dy };
    document.body.dispatchEvent(Object.assign(new Event('touchstart', { bubbles: true }), {
      touches: [start], changedTouches: [start],
    }));
    vi.advanceTimersByTime(150);
    document.body.dispatchEvent(Object.assign(new Event('touchend', { bubbles: true }), {
      touches: [], changedTouches: [end],
    }));
  }

  it('moves on an upward swipe', () => {
    const { travel } = mount();
    swipe(10, -100);
    expect(travel).toHaveBeenCalledExactlyOnceWith(0, 1, 'flight');
  });

  it('ignores a sideways swipe even with substantial vertical movement', () => {
    const { travel } = mount();
    swipe(120, -60);
    expect(travel).not.toHaveBeenCalled();
  });
});

describe('links, location and focus', () => {
  function link(hash: string) {
    const anchor = document.createElement('a');
    anchor.href = hash;
    element('.site-header').append(anchor);
    return anchor;
  }

  function click(target: HTMLElement, options: MouseEventInit = {}) {
    const event = new MouseEvent('click', { bubbles: true, cancelable: true, ...options });
    target.dispatchEvent(event);
    return event.defaultPrevented;
  }

  it('intercepts project, projects and back-to-top links', () => {
    const { travel } = mount();
    expect(click(link('#b'))).toBe(true);
    expect(click(link('#projects'))).toBe(true);
    expect(click(link('#top'))).toBe(true);
    expect(travel.mock.calls).toEqual([[0, 2, 'flight'], [2, 1, 'flight'], [1, 0, 'flight']]);
  });

  it('leaves modified clicks alone', () => {
    const { travel } = mount();
    const anchor = link('#b');
    for (const modifier of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }]) {
      expect(click(anchor, modifier)).toBe(false);
    }
    expect(travel).not.toHaveBeenCalled();
  });

  it('selects a stop in the bar by index and focuses its heading on arrival', () => {
    const { travel } = mount();
    const dot = element('[data-stop-bar-item="2"]');
    // A different href distinguishes the bar's callback from ordinary link handling.
    dot.setAttribute('href', '#a');
    expect(click(dot)).toBe(true);
    expect(travel).toHaveBeenCalledExactlyOnceWith(0, 2, 'flight');
    vi.advanceTimersByTime(620);
    expect(document.activeElement).toBe(element('#b-t'));
  });

  it('flies to skills on hashchange', () => {
    const { travel } = mount();
    history.replaceState(null, '', '#skills');
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    expect(travel).toHaveBeenCalledExactlyOnceWith(0, 3, 'flight');
  });

  it('shows skills instantly when the page opens at #skills', () => {
    location.hash = '#skills';
    const { travel, stops } = mount();
    expect(travel).toHaveBeenCalledExactlyOnceWith(0, 3, 'instant');
    expect(stops.index).toBe(3);
    expect(element('#skills').hasAttribute('data-shown')).toBe(true);
    expect(location.hash).toBe('#skills');
  });

  describe('an address with a broken fragment (#%), which cannot be decoded', () => {
    it('mounts the journey at the hero all the same', () => {
      history.replaceState(null, '', '#%');
      const { travel, stops } = mount();
      expect(document.documentElement.hasAttribute('data-stops')).toBe(true);
      expect(stops.index).toBe(0);
      expect(travel).not.toHaveBeenCalled();
    });

    it('is left alone when the address changes to one, and the journey goes on working', () => {
      const { travel, stops } = mount();
      history.replaceState(null, '', '#%E0%A4%A');
      // (A listener's error is not rethrown by dispatchEvent: it is reported to the window.)
      let thrown: unknown = null;
      const caught = (e: ErrorEvent) => { thrown = e.error ?? e.message; e.preventDefault(); };
      window.addEventListener('error', caught);
      window.dispatchEvent(new HashChangeEvent('hashchange'));
      window.removeEventListener('error', caught);
      expect(thrown).toBeNull();
      expect(travel).not.toHaveBeenCalled();
      stops.go(1);
      expect(travel).toHaveBeenCalledExactlyOnceWith(0, 1, 'flight');
    });

    it('leaves a click on such a link to the browser', () => {
      const { travel } = mount();
      const anchor = link('#%');
      let thrown: unknown = null;
      const caught = (e: ErrorEvent) => { thrown = e.error ?? e.message; e.preventDefault(); };
      window.addEventListener('error', caught);
      expect(click(anchor)).toBe(false);
      window.removeEventListener('error', caught);
      expect(thrown).toBeNull();
      expect(travel).not.toHaveBeenCalled();
    });
  });

  describe('a visitor who scrolled down the plain page before the journey was ready', () => {
    /** The page as it stands scrolled: where each stop's top is in the window (768 high in jsdom). */
    function scrolled(by: number, tops: Record<string, number>, height = 900) {
      vi.stubGlobal('scrollY', by);
      for (const [id, top] of Object.entries(tops)) {
        vi.spyOn(element(`#${id}`), 'getBoundingClientRect')
          .mockReturnValue({ top, bottom: top + height, height, left: 0, right: 1000, width: 1000, x: 0, y: top } as DOMRect);
      }
    }

    it('opens at the stop they were reading, not back at the hero', () => {
      scrolled(2600, { a: -1400, b: -500, skills: 400, contact: 1300 });
      const { travel, stops } = mount();
      expect(travel).toHaveBeenCalledExactlyOnceWith(0, 2, 'instant');
      expect(stops.index).toBe(2);
      expect(element('#b').hasAttribute('data-shown')).toBe(true);
      expect(element('#b').hasAttribute('data-current')).toBe(true);
      expect(location.hash).toBe('#b');
      expect(element('.site-header').hasAttribute('data-hidden')).toBe(false);
    });

    it('opens at the last stop for a visitor at the bottom of the page', () => {
      scrolled(9000, { a: -7800, b: -6900, skills: -6000, contact: 100 });
      const { travel, stops } = mount();
      expect(travel).toHaveBeenCalledExactlyOnceWith(0, 4, 'instant');
      expect(stops.index).toBe(4);
    });

    it('takes a stop as being read once its top is past the middle of the window', () => {
      scrolled(700, { a: 385, b: 1285, skills: 2185, contact: 3085 });
      expect(mount().stops.index).toBe(0);
    });

    it('and from the moment its top reaches the middle', () => {
      scrolled(701, { a: 384, b: 1284, skills: 2184, contact: 3084 });
      expect(mount().stops.index).toBe(1);
    });

    it('takes the last stop at the very end of the page, though its top is below the middle (a tall window)', () => {
      // 768 high in jsdom, stops 300 high: the last one's bottom edge is just in the window.
      scrolled(1500, { a: -432, b: -132, skills: 168, contact: 468 }, 300);
      expect(mount().stops.index).toBe(4);
    });

    it('and with a little of it still below the window (the last stop grows as the stage switches on)', () => {
      scrolled(1476, { a: -408, b: -108, skills: 192, contact: 492 }, 300);
      expect(mount().stops.index).toBe(4);
    });

    it('but not while more than a tenth of a window is still to come', () => {
      // 768 high: the last stop's bottom edge is 80 px below the window.
      scrolled(1420, { a: -352, b: -52, skills: 248, contact: 548 }, 300);
      expect(mount().stops.index).toBe(3);
    });

    it('stays at the hero while the visitor is still on the opening screen', () => {
      scrolled(200, { a: 568, b: 1468, skills: 2368, contact: 3268 });
      const { travel, stops } = mount();
      expect(stops.index).toBe(0);
      expect(travel).not.toHaveBeenCalled();
      expect(location.hash).toBe('');
    });

    it('stays at the hero when nothing was scrolled, wherever the stops lie', () => {
      scrolled(0, { a: 100, b: 200, skills: 300, contact: 350 });
      const { travel, stops } = mount();
      expect(stops.index).toBe(0);
      expect(travel).not.toHaveBeenCalled();
    });

    it('lets a link to a stop win over the scroll position while the visitor has not moved', () => {
      location.hash = '#skills';
      scrolled(2600, { a: -1400, b: -500, skills: 400, contact: 1300 });
      const { travel, stops } = mount();
      expect(travel).toHaveBeenCalledExactlyOnceWith(0, 3, 'instant');
      expect(stops.index).toBe(3);
    });

    it('opens where they are once they have scrolled on by hand from an old link', () => {
      // A header link clicked on the plain page, or a reload at a stop: the address still says #a.
      history.replaceState(null, '', '#a');
      document.body.dispatchEvent(new WheelEvent('wheel', { deltaY: 300, bubbles: true }));
      scrolled(3500, { a: -2300, b: -1400, skills: -500, contact: 400 });
      const { travel, stops } = mount();
      expect(travel).toHaveBeenCalledExactlyOnceWith(0, 3, 'instant');
      expect(stops.index).toBe(3);
      expect(location.hash).toBe('#skills');
    });

    // (A reload inside the journey comes back at the top of the page, its address still naming the stop.)
    it.each([
      ['a key up', () => new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true })],
      ['the space bar', () => new KeyboardEvent('keydown', { key: ' ', bubbles: true })],
      ['the wheel turned up', () => new WheelEvent('wheel', { deltaY: -120, bubbles: true })],
      ['a finger', () => new Event('touchmove', { bubbles: true })],
    ])('keeps the link at the top of the page after %s there', (_what, hand) => {
      history.replaceState(null, '', '#b');
      document.body.dispatchEvent(hand());
      scrolled(0, { a: 900, b: 1800, skills: 2700, contact: 3600 });
      const { travel, stops } = mount();
      expect(stops.index).toBe(2);
      expect(travel).toHaveBeenCalledExactlyOnceWith(0, 2, 'instant');
      expect(location.hash).toBe('#b');
    });

    it('and on the opening screen after a flick of the wheel that skipped the name being written', () => {
      history.replaceState(null, '', '#b');
      document.body.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, bubbles: true }));
      scrolled(100, { a: 668, b: 1568, skills: 2468, contact: 3368 });
      expect(mount().stops.index).toBe(2);
      expect(location.hash).toBe('#b');
    });

    it('lets a link clicked after scrolling win again', () => {
      document.body.dispatchEvent(new WheelEvent('wheel', { deltaY: 300, bubbles: true }));
      history.replaceState(null, '', '#skills');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
      // (The page is still on its way there: the smooth scroll has only reached stop b.)
      scrolled(2600, { a: -1400, b: -500, skills: 400, contact: 1300 });
      expect(mount().stops.index).toBe(3);
    });

    it('opens where they are when they have scrolled away by hand from a link to the top', () => {
      history.replaceState(null, '', '#top');
      document.body.dispatchEvent(new WheelEvent('wheel', { deltaY: 300, bubbles: true }));
      scrolled(2600, { a: -1400, b: -500, skills: 400, contact: 1300 });
      expect(mount().stops.index).toBe(2);
    });

    it('opens at the hero for a link to the top, though the page is still scrolling up to it', () => {
      history.replaceState(null, '', '#top');
      scrolled(2600, { a: -1400, b: -500, skills: 400, contact: 1300 });
      const { travel, stops } = mount();
      expect(stops.index).toBe(0);
      expect(travel).not.toHaveBeenCalled();
    });

    it('falls back to the scroll position when the link names nothing on the page', () => {
      location.hash = '#nowhere';
      scrolled(2600, { a: -1400, b: -500, skills: 400, contact: 1300 });
      expect(mount().stops.index).toBe(2);
    });

    it('passes over a stop that is not laid out', () => {
      scrolled(2600, { a: -1400, b: -500, skills: 400, contact: 1300 });
      vi.spyOn(element('#b'), 'getBoundingClientRect')
        .mockReturnValue({ top: 0, bottom: 0, height: 0, left: 0, right: 0, width: 0, x: 0, y: 0 } as DOMRect);
      const els = [element('[data-hero]'), ...document.querySelectorAll('main [data-stop], body > [data-stop]')];
      expect(stopBeingRead(els, 2600, 768)).toBe(1);
    });
  });

  it('travels to the stop containing a newly focused control', () => {
    const { travel } = mount();
    const button = document.createElement('button');
    element('#b [data-stop-anchor]').append(button);
    button.focus();
    expect(travel).toHaveBeenCalledExactlyOnceWith(0, 2, 'flight');
  });
});

describe('the first move waits for the world', () => {
  function mountWaiting() {
    vi.mocked(mountBook).mockReset().mockReturnValueOnce(screen()).mockReturnValueOnce(screen());
    let ready = false;
    let callback: (() => void) | null = null;
    const whenReady = vi.fn((fn: () => void) => { callback = fn; });
    const travel = vi.fn(() => 1000);
    mountStops(element('[data-hero]'), { travel, ready: () => ready, whenReady }, {
      reducedMotion: () => false,
      night: () => false,
    });
    const html = document.documentElement;
    return {
      travel, whenReady, html,
      becomeReady: () => { ready = true; callback?.(); },
    };
  }
  const press = (key: string) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));

  it('holds a move off the hero until the world is ready, then plays it', () => {
    const { travel, whenReady, html, becomeReady } = mountWaiting();
    press('PageDown');
    expect(travel).not.toHaveBeenCalled();
    expect(html.hasAttribute('data-waiting')).toBe(true);
    expect(html.dataset.at).toBe('top');
    press('PageDown');
    expect(whenReady).toHaveBeenCalledTimes(1);
    becomeReady();
    expect(travel).toHaveBeenCalledExactlyOnceWith(0, 1, 'flight');
    expect(html.hasAttribute('data-waiting')).toBe(false);
  });

  it('plays the latest move asked for while waiting', () => {
    const { travel, becomeReady } = mountWaiting();
    press('PageDown');
    press('End');
    becomeReady();
    expect(travel).toHaveBeenCalledExactlyOnceWith(0, 4, 'flight');
  });

  it('cancels a held move on the way back to the top', () => {
    const { travel, html, becomeReady } = mountWaiting();
    press('PageDown');
    press('PageUp');
    expect(html.hasAttribute('data-waiting')).toBe(false);
    becomeReady();
    expect(travel).not.toHaveBeenCalled();
  });

  it('never holds a move when the stage is ready', () => {
    const { travel, whenReady, becomeReady } = mountWaiting();
    becomeReady();
    press('PageDown');
    expect(whenReady).not.toHaveBeenCalled();
    expect(travel).toHaveBeenCalledExactlyOnceWith(0, 1, 'flight');
  });
});

describe('preparing the next stop', () => {
  const frames = (n: number) => vi.advanceTimersByTime(16 * n);

  it('draws the first stop from the hero, closed then open, and says when it has', () => {
    const { stops } = mount();
    const a = element('#a');
    const done = vi.fn();
    stops.warm(false, done);
    expect(a.dataset.warm).toBe('closed');
    expect(a.hasAttribute('data-ready')).toBe(true);
    // Not kept: it stays out of sight, its animations switched off (stops.css).
    expect(a.hasAttribute('data-away')).toBe(true);
    frames(3);
    expect(a.dataset.warm).toBe('closed');
    frames(1);
    expect(a.dataset.warm).toBe('');
    expect(done).not.toHaveBeenCalled();
    frames(4);
    expect(a.hasAttribute('data-warm')).toBe(false);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('keeps the first stop laid out when asked, and does nothing the second time', () => {
    const { stops } = mount();
    const a = element('#a');
    stops.warm(true);
    expect(a.hasAttribute('data-away')).toBe(false);
    frames(8);
    expect(a.hasAttribute('data-warm')).toBe(false);
    const done = vi.fn();
    stops.warm(true, done);
    // Already ready: told at once, and not drawn again.
    expect(done).toHaveBeenCalledTimes(1);
    expect(a.hasAttribute('data-warm')).toBe(false);
  });

  it('answers at once when there is nothing to draw', () => {
    const { stops } = mount();
    stops.go(2, 'instant');
    const done = vi.fn();
    stops.warm(true, done);
    expect(done).toHaveBeenCalledTimes(1);
    expect(document.querySelector('[data-warm]')).toBeNull();
  });

  it('tells a second caller only when the drawing under way is over', () => {
    const { stops } = mount();
    stops.warm(true);
    frames(3);
    const second = vi.fn();
    stops.warm(true, second);
    expect(second).not.toHaveBeenCalled();
    frames(4);
    expect(second).not.toHaveBeenCalled();
    frames(1);
    expect(second).toHaveBeenCalledTimes(1);
    expect(element('#a').hasAttribute('data-warm')).toBe(false);
  });

  it('draws the stop after this one only once its book has opened, in a free moment', () => {
    const idle = vi.fn((fn: () => void) => { fn(); return 1; });
    vi.stubGlobal('requestIdleCallback', idle);
    const { stops } = mount();
    stops.go(1);
    vi.advanceTimersByTime(620);
    expect(element('#a').hasAttribute('data-shown')).toBe(true);
    // The book opens from 350 ms for 1150 ms; the next stop waits 300 ms more.
    vi.advanceTimersByTime(1799);
    expect(element('#b').hasAttribute('data-warm')).toBe(false);
    expect(idle).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(idle).toHaveBeenCalledWith(expect.any(Function), { timeout: 1500 });
    expect(element('#b').dataset.warm).toBe('closed');
  });

  it('leaves its chores to the host while a move is playing', () => {
    vi.mocked(mountBook).mockReset().mockReturnValueOnce(screen()).mockReturnValueOnce(screen());
    vi.stubGlobal('requestIdleCallback', (fn: () => void) => { fn(); return 1; });
    const waiting: (() => void)[] = [];
    const whenQuiet = vi.fn((chore: () => void) => { waiting.push(chore); });
    const stops = mountStops(element('[data-hero]'), { travel: () => 1000, whenQuiet }, { reducedMotion: () => false, night: () => false });
    stops.go(1);
    vi.advanceTimersByTime(620 + 1800);
    // The next stop's first drawing waits for the host's word.
    expect(whenQuiet).toHaveBeenCalledTimes(1);
    expect(element('#b').hasAttribute('data-warm')).toBe(false);
    waiting.shift()!();
    expect(element('#b').dataset.warm).toBe('closed');
    // So does tidying the stop just left.
    stops.go(2);
    vi.advanceTimersByTime(2000);
    const a = element('#a');
    expect(a.hasAttribute('data-away')).toBe(false);
    while (waiting.length) waiting.shift()!();
    expect(a.hasAttribute('data-away')).toBe(true);
  });
});
