import type { Vector3 } from 'three';
import { visitorMoved } from './moved';
import { mountBook, type Book } from './book';
import { createWheelGesture, swipeDirection } from './gesture';
import { mountPetalTitle, type PetalTitle } from './petaltitle';
import { setArrive } from './stopparts';
import { mountStopBar, type StopBar } from '../site/stopbar';

/**
 * The site as a series of stops along the path through the grove: the hero, each
 * project, skills, contact. One scroll gesture, swipe, Page Down or Space flies the
 * camera to the next stop; back goes back one; the bar of stop names (across the top; at the bottom on phones) and
 * the nav links jump straight to any stop. Input is never held for longer than a flight: a new gesture
 * during one simply retargets it.
 *
 * Each stop (`[data-stop]`, with `data-station` = its station on the camera path) is a
 * fixed layer over the grove. On arrival its title gathers from petals, and its book
 * appears and opens (or its plaques swing in, or its slips flutter down); on leaving it
 * fades as the camera flies on. Its parts are placed each frame from points in the 3D
 * scene, so they sit in the grove and drift with it while the camera moves.
 *
 * This runs only with the 3D world (`html[data-stops]`); without it the page is a
 * normal scrolling page with everything open.
 */

export type Travel = 'flight' | 'calm' | 'instant';

export interface StopsHost {
  /** Move from stop `from` to stop `to` (0 = the hero). Returns the ms until the camera arrives. */
  travel(from: number, to: number, how: Travel): number;
  /**
   * Whether the first move off the hero can play now (the world loaded and warmed, the
   * hero's picture taken for the cut). When it can't, the move waits: `whenReady` calls
   * back once it can. Without these, moves are never held.
   */
  ready?(): boolean;
  whenReady?(callback: () => void): void;
  /**
   * Called right after `travel`. A host that knows better than a timer when the move it
   * has just begun is over (recorded mode: when its clip has got there) keeps `done`,
   * calls it then, and returns true; the stop's content appears at that call, not before.
   */
  arrival?(done: () => void): boolean;
  /**
   * Work that can wait (tidying the stop just left, preparing the next one) is handed to
   * this by a host that plays its moves as recordings: it runs each chore once no move is
   * playing, so that nothing else works the computer while one is. Without it they run
   * at once.
   */
  whenQuiet?(chore: () => void): void;
}

export interface StopsWorld {
  setPlace(index: number, open: number): void;
  anchor(station: number): { point: Vector3; side: 1 | -1 } | null;
  project(point: Vector3): { x: number; y: number; ahead: boolean };
}

export interface Stops {
  readonly index: number;
  readonly count: number;
  go(index: number, how?: Travel, focus?: boolean): void;
  /** Place the stops' HTML on the scene. Call after the world has drawn this frame. */
  update(world: StopsWorld | null, now: number): void;
  /** Screen areas holding text, for the petals and fireflies to keep out of. */
  textRects(): DOMRect[];
  /**
   * Paint every stop once, all but invisibly, while the hero is idle. The first time a
   * browser paints them it compiles its drawing shaders (about 0.2 s, once a session),
   * which would otherwise stall the first flight. With `keep`, the first stop then stays
   * ready to be flown to (laid out, its styles settled): the move to it changes nothing
   * in the page but what moves. `done` is told once it has been painted (at once if
   * there was nothing to paint).
   */
  warm(keep?: boolean, done?: () => void): void;
}

interface Stop {
  el: HTMLElement;
  id: string;
  station: number;
  title: HTMLElement | null;
  petals: PetalTitle | null;
  anchorEl: HTMLElement | null;
  book: Book | null;
  arriveEls: HTMLElement[];
  focusEl: HTMLElement | null;
  /** When it last arrived (ms), or null while away. */
  arrivedAt: number | null;
  /** How far its book has opened, and its plaques or slips have come in, since it arrived (0 to 1). */
  opened: number;
  arrived: number;
}

/** Arrival timings, ms after the stop appears. */
const OPEN_DELAY = 350;
const OPEN_MS = 1150;
const ARRIVE_MS = 1300;
const LANTERN_MS = 900;
/** Content appears this far through a flight, as the camera settles. */
const APPEAR_AT = 0.62;
/** Leaving: the content fades over this long (CSS). */
const LEAVE_MS = 380;
/** The paintings start moving this long after the stop appears (its fade-in is 520 ms). */
const HERE_MS = 600;
/** The next stop is prepared this long after the book has opened (ms). */
const WARM_AFTER = 300;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const smooth = (v: number) => { const k = clamp(v, 0, 1); return k * k * (3 - 2 * k); };

/**
 * Until the journey mounts, the page is an ordinary scrolling one, and on a slow machine
 * or connection that lasts long enough to scroll down and start reading. Which stop is
 * on screen then: the last whose top has come up past the middle of the window. 0, the
 * hero, when the page hasn't been scrolled or the visitor is still on the opening screen.
 * At the very end of the page it is the last stop, however short: in a tall window its top
 * never comes up as far as the middle. (The end of the page: the last stop's bottom edge is
 * in the window, give or take a tenth of it. Not to the pixel: on a phone the last stop
 * grows by 24 px as the stage switches on, just before this is asked.)
 */
export function stopBeingRead(els: readonly Element[], scrolled: number, windowHeight: number): number {
  if (!(scrolled > 0)) return 0;
  let reading = 0;
  let last = 0;
  els.forEach((el, i) => {
    if (i === 0) return;
    const box = el.getBoundingClientRect();
    if (!(box.height > 0)) return;
    last = i;
    if (box.top <= windowHeight / 2) reading = i;
  });
  if (last > reading && els[last].getBoundingClientRect().bottom <= windowHeight * 1.1) reading = last;
  return reading;
}

export function mountStops(hero: HTMLElement, host: StopsHost, options: { reducedMotion(): boolean; night(): boolean }): Stops {
  const html = document.documentElement;
  const phone = matchMedia('(max-width: 700px)');
  const els = [hero, ...document.querySelectorAll<HTMLElement>('main [data-stop], body > [data-stop]')];
  // Asked now, while the page still scrolls: data-stops lays every stop over the window.
  const reading = stopBeingRead(els, window.scrollY, window.innerHeight);
  // The stops go from the plain page to hidden overlays at once: without data-stops-init
  // their opacity would fade from 1 to 0 over the hero (a flash of plaques and slips on
  // the first load, as the main thread was busy and the fade played out on its own).
  html.dataset.stopsInit = '';
  html.dataset.stops = '';
  void html.offsetWidth;
  requestAnimationFrame(() => requestAnimationFrame(() => delete html.dataset.stopsInit));

  const stops: Stop[] = els.map((el, i) => {
    const title = el.querySelector<HTMLElement>('[data-chapter]');
    const bookEl = el.querySelector<HTMLElement>('[data-book]');
    return {
      el,
      id: i === 0 ? 'top' : el.id,
      station: i === 0 ? 0 : Number(el.dataset.station),
      title,
      petals: title ? mountPetalTitle(title, { night: options.night, light: phone.matches, reducedMotion: options.reducedMotion }) : null,
      anchorEl: el.querySelector<HTMLElement>('[data-stop-anchor]'),
      book: bookEl ? mountBook(bookEl) : null,
      arriveEls: [...el.querySelectorAll<HTMLElement>('[data-ema], [data-slips]')],
      focusEl: el.querySelector<HTMLElement>('h1, h2'),
      arrivedAt: null,
      opened: 0,
      arrived: 0,
    };
  });
  for (const s of stops.slice(1)) {
    s.petals?.reset();
    s.book?.setOpen(0);
    s.arriveEls.forEach((e) => setArrive(e, 0));
    // Out of sight: its pictures aren't painted and its animations wait (stops.css).
    s.el.dataset.away = '';
  }

  let index = 0;
  let flying = false;
  let timers: number[] = [];
  const header = document.querySelector<HTMLElement>('.site-header');
  const headerLinks = header ? [...header.querySelectorAll<HTMLAnchorElement>('.site-header__nav a')] : [];
  const barEl = document.querySelector<HTMLElement>('[data-stop-bar]');
  const bar: StopBar | null = barEl ? mountStopBar(barEl, { onSelect: (i) => go(i, undefined, true) }) : null;

  const calm = () => options.reducedMotion();
  /** Runs a chore that can wait: at once, or when the host says no move is playing. */
  const quiet = (chore: () => void) => { if (host.whenQuiet) host.whenQuiet(chore); else chore(); };
  /** Once the main thread has a free moment (or at the latest after `limit` ms). */
  const idle = (chore: () => void, limit: number) => {
    if (typeof requestIdleCallback === 'function') requestIdleCallback(() => chore(), { timeout: limit });
    else window.setTimeout(chore, 0);
  };

  function appear(i: number, now: number) {
    const s = stops[i];
    if (i === 0) return;
    s.el.dataset.shown = '';
    s.arrivedAt = now;
    s.opened = s.arrived = 0;
    // Its paintings come alive once it has finished appearing (stops.css): still until then.
    const arrived = now;
    window.setTimeout(() => {
      if (s.arrivedAt !== arrived || !s.el.hasAttribute('data-shown')) return;
      s.el.dataset.here = '';
    }, HERE_MS);
    // The next stop is drawn for the first time once this one's book has opened, in a free
    // moment: laying out and painting a book takes 100 to 200 ms on built-in graphics,
    // which used to fall in the middle of the opening and made it catch.
    window.setTimeout(() => {
      if (s.arrivedAt !== arrived || !s.el.hasAttribute('data-shown')) return;
      idle(() => quiet(() => { if (s.arrivedAt === arrived && s.el.hasAttribute('data-shown')) warmStop(i + 1); }), 1500);
    }, calm() ? HERE_MS : OPEN_DELAY + OPEN_MS + WARM_AFTER);
    s.book?.go(0);
    if (calm()) {
      s.opened = s.arrived = 1;
      s.book?.setOpen(1);
      s.arriveEls.forEach((e) => setArrive(e, 1));
    }
    // The petals gather where the title will stand: wait until it has been placed.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (s.arrivedAt !== null && s.el.hasAttribute('data-shown')) void s.petals?.play();
    }));
  }

  /**
   * Draws a stop once, all but invisibly, so its book is painted before you fly there:
   * first closed (its cover), then open (its pages). Stops that are showing, or being
   * flown to, are left alone.
   */
  /** Who is waiting to hear that the stop being drawn has been drawn. */
  let warming: (() => void)[] = [];
  function warmStop(i: number, keep = false, done?: () => void) {
    const s = stops[i];
    // (Being drawn already: told when that is over, not before.)
    if (s?.el.hasAttribute('data-warm')) {
      if (done) warming.push(done);
      return;
    }
    if (!s || i === 0 || i === index || s.el.hasAttribute('data-shown')) return done?.();
    // (Already kept ready: nothing to do again.)
    if (keep && s.el.hasAttribute('data-ready') && !s.el.hasAttribute('data-away')) return done?.();
    s.el.dataset.ready = '';
    // Kept ready: its styles are settled now, in this quiet moment, not as the move starts
    // (stops.css: a stop that is away has every animation inside it switched off, and
    // undoing that restyles all of it).
    if (keep) delete s.el.dataset.away;
    s.el.dataset.warm = 'closed';
    let frames = 8;
    const tick = () => {
      if (--frames === 4) s.el.dataset.warm = '';
      if (frames > 0 && index !== i) return requestAnimationFrame(tick);
      delete s.el.dataset.warm;
      const told = warming;
      warming = [];
      done?.();
      told.forEach((fn) => fn());
    };
    requestAnimationFrame(tick);
  }

  function leave(i: number) {
    const s = stops[i];
    if (i === 0) return;
    delete s.el.dataset.shown;
    delete s.el.dataset.here;
    const left = s.arrivedAt;
    // (Its own timer: a new move during the flight mustn't cancel this stop's clean-up.)
    window.setTimeout(() => quiet(() => {
      // (Not if you have turned back to it meanwhile: it is being flown to again.)
      if (s.el.hasAttribute('data-shown') || s.arrivedAt !== left || stops[index] === s) return;
      s.arrivedAt = null;
      s.el.dataset.away = '';
      s.petals?.reset();
      s.opened = s.arrived = 0;
      s.book?.setOpen(0);
      s.arriveEls.forEach((e) => setArrive(e, 0));
    }), LEAVE_MS + 50);
  }

  function mark(i: number) {
    stops.forEach((s, k) => s.el.toggleAttribute('data-current', k === i));
    // Painted from the start of the flight, so it is ready by the time it appears.
    delete stops[i].el.dataset.away;
    // (Not the hero: its data-ready is the stage's, set at the first 3D frame, when the
    // stills fade out over it. Set here, at mount, they faded over an empty canvas.)
    if (i !== 0) stops[i].el.dataset.ready = '';
    bar?.setCurrent(i);
    if (header) {
      header.toggleAttribute('data-hidden', i === 0);
      // (Recorded mode keeps the hidden header drawn, and so out of reach this way: recorded.css.)
      if ('recorded' in html.dataset) header.inert = i === 0;
    }
    // The header's section links light the one this stop belongs to, like the bar.
    const section = i === 0 ? '' : ['skills', 'contact'].includes(stops[i].id) ? `#${stops[i].id}` : '#projects';
    headerLinks.forEach((a) => {
      const on = a.getAttribute('href') === section;
      a.toggleAttribute('data-current', on);
      if (on) a.setAttribute('aria-current', 'location');
      else a.removeAttribute('aria-current');
    });
    // (Named apart from the stops' own data-stop: a change to that name on the root made the
    // browser restyle the whole page, 70 to 120 ms on built-in graphics, at every move.)
    html.dataset.at = stops[i].id;
    const hash = i === 0 ? location.pathname + location.search : `#${stops[i].id}`;
    history.replaceState(null, '', hash);
  }

  /** A move off the hero waiting for the world (see go). */
  let held: { to: number; how?: Travel; focus: boolean } | null = null;

  function go(target: number, how?: Travel, focus = false) {
    const to = clamp(Math.round(target), 0, stops.length - 1);
    if (to === 0 && held) {
      // Back up while a move waited: the visitor stays on the hero after all.
      held = null;
      delete html.dataset.waiting;
    }
    if (to === index && !flying) {
      if (focus) stops[to].focusEl?.focus({ preventScroll: true });
      return;
    }
    if (to === index) return;
    const from = index;
    const mode: Travel = how ?? (calm() ? 'calm' : 'flight');
    // Off the hero before the world is ready: hold the move (the hint says so) and play
    // it, cut and all, once it is. A move asked for meanwhile replaces it.
    if (from === 0 && mode !== 'instant' && host.ready && host.whenReady && !host.ready()) {
      const first = !held;
      held = { to, how, focus };
      html.dataset.waiting = '';
      if (first) {
        host.whenReady(() => {
          const move = held;
          held = null;
          delete html.dataset.waiting;
          if (move && index === 0) go(move.to, move.how, move.focus);
        });
      }
      return;
    }
    timers.forEach(clearTimeout);
    timers = [];
    leave(from);
    index = to;
    mark(to);
    flying = true;
    const ms = host.travel(from, to, mode);
    const appearIn = mode === 'instant' ? 0 : mode === 'calm' ? ms * 0.5 : ms * APPEAR_AT;
    const done = () => {
      if (index !== to) return;
      appear(to, performance.now());
      if (focus && stops[to].focusEl) {
        stops[to].focusEl!.setAttribute('tabindex', '-1');
        stops[to].focusEl!.focus({ preventScroll: true });
      }
    };
    if (mode === 'flight' && host.arrival?.(() => { done(); if (index === to) flying = false; })) return;
    if (appearIn <= 0) done();
    else timers.push(window.setTimeout(done, appearIn));
    timers.push(window.setTimeout(() => { if (index === to) flying = false; }, ms));
  }

  // ---- input -------------------------------------------------------------------

  /** Can this element (or one inside the stop) scroll further in that direction itself? */
  function scrollsItself(target: EventTarget | null, dy: number): boolean {
    for (let el = target instanceof Element ? target : null; el && el !== document.body; el = el.parentElement) {
      if (el.scrollHeight <= el.clientHeight + 1) continue;
      const style = getComputedStyle(el).overflowY;
      if (style !== 'auto' && style !== 'scroll') continue;
      if (dy > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0) return true;
    }
    return false;
  }

  const wheel = createWheelGesture();
  addEventListener('wheel', (e) => {
    if (e.ctrlKey) return; // pinch zoom
    const dy = e.deltaY * (e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? innerHeight : 1);
    if (Math.abs(e.deltaX) > Math.abs(dy)) return; // sideways: the book's business
    if (scrollsItself(e.target, dy)) { wheel.reset(); return; }
    const move = wheel.feed(dy, e.timeStamp || performance.now());
    if (move) go(index + move);
  }, { passive: true });

  let touch: { x: number; y: number; t: number; target: EventTarget | null } | null = null;
  addEventListener('touchstart', (e) => {
    const t = e.touches[0];
    touch = e.touches.length === 1 ? { x: t.clientX, y: t.clientY, t: e.timeStamp, target: e.target } : null;
  }, { passive: true });
  addEventListener('touchend', (e) => {
    if (!touch) return;
    const t = e.changedTouches[0];
    const dy = t.clientY - touch.y;
    if (!scrollsItself(touch.target, -dy)) {
      const move = swipeDirection(t.clientX - touch.x, dy, e.timeStamp - touch.t);
      if (move) go(index + move);
    }
    touch = null;
  }, { passive: true });

  const typing = (el: Element | null) => !!el && (el.matches('input, textarea, select, [contenteditable]:not([contenteditable="false"])'));
  addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    const target = e.target as Element | null;
    if (typing(target)) return;
    let move = 0;
    let jump: number | null = null;
    switch (e.key) {
      case 'PageDown': case 'ArrowDown': move = 1; break;
      case 'PageUp': case 'ArrowUp': move = -1; break;
      case ' ':
        if (target?.closest('button, a, summary, [role="button"]')) return;
        move = e.shiftKey ? -1 : 1;
        break;
      case 'Home': jump = 0; break;
      case 'End': jump = stops.length - 1; break;
      case 'ArrowRight': case 'ArrowLeft': {
        const book = stops[index].book;
        if (!book || target?.closest('[data-book]')) return;
        if (e.key === 'ArrowRight' ? book.next() : book.prev()) e.preventDefault();
        return;
      }
      default: return;
    }
    e.preventDefault();
    go(jump ?? index + move, undefined, true);
  });

  // In-page links (the nav, the name, "back to top"): fly to the stop that holds the target.
  function stopFor(id: string): number {
    if (!id || id === 'top') return 0;
    if (id === 'projects') return stops.findIndex((s) => s.el.closest('#projects'));
    const el = document.getElementById(id);
    return el ? stops.findIndex((s) => s.el === el || s.el.contains(el)) : -1;
  }
  /** The stop an address's fragment names, -1 for none. A broken fragment (#%) names none:
   *  decoding it throws, which used to stop the journey from mounting at all. */
  function stopForHash(hash: string): number {
    let id: string;
    try { id = decodeURIComponent(hash.slice(1)); } catch { return -1; }
    return stopFor(id);
  }
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = (e.target as Element).closest<HTMLAnchorElement>('a[href^="#"]');
    if (!a || a.closest('[data-stop-bar]')) return;
    const i = stopForHash(a.hash);
    if (i < 0) return;
    e.preventDefault();
    go(i, undefined, true);
  });
  addEventListener('hashchange', () => {
    const i = stopForHash(location.hash);
    if (i >= 0) go(i);
  });

  // Keyboard users tabbing into a stop that isn't showing: go there.
  document.addEventListener('focusin', (e) => {
    const i = stops.findIndex((s) => s.el.contains(e.target as Node));
    if (i >= 0 && i !== index) go(i);
  });

  // Arriving with a link to a stop (#stealth, #contact): start there. Without one, a
  // visitor who had scrolled down the plain page and was reading starts at the stop they
  // were reading. (The journey used to open at the hero whatever they were looking at:
  // half a minute into a visit on a slow connection, their place was gone.)
  // Their place only counts for more than a link when they have scrolled by hand since the
  // link was named (moved.ts) and are at a stop: an address still naming an earlier stop (a
  // header link clicked on the plain page, a shared link) threw them back to it just the
  // same. At the top of the page the link decides, whatever was pressed there: a reload in
  // the middle of the journey comes back at the top, its address still naming the stop.
  const linked = location.hash.length > 1 ? stopForHash(location.hash) : -1;
  const start = linked >= 0 && !(visitorMoved() && reading > 0) ? linked : reading;
  mark(0);
  if (start > 0) go(start, 'instant');

  // ---- placing the stops on the scene ----------------------------------------------

  return {
    get index() { return index; },
    get count() { return stops.length; },
    go,

    update(world, now) {
      const vw = innerWidth;
      const vh = innerHeight;
      const small = phone.matches;
      stops.forEach((s, i) => {
        if (i === 0) return;
        const t = s.arrivedAt === null ? 0 : now - s.arrivedAt;
        const shownish = s.el.hasAttribute('data-shown') || s.arrivedAt !== null;
        // The lantern by a project's tree lights as you arrive and stays lit while you're there.
        if (s.station >= 1 && s.station <= 3) world?.setPlace(s.station - 1, shownish ? smooth(t / LANTERN_MS) : 0);
        if (!shownish) return;
        // With reduced motion a stop is all there as soon as it shows. (Asked on every frame:
        // switched on while a stop was still arriving, it used to leave the book shut. And
        // an arrival only goes forward: switched off again, it used to play a second time.)
        const still = calm();
        s.opened = Math.max(s.opened, still ? 1 : smooth((t - OPEN_DELAY) / OPEN_MS));
        s.arrived = Math.max(s.arrived, still ? 1 : smooth(t / ARRIVE_MS));
        s.book?.setOpen(s.opened);
        s.arriveEls.forEach((e) => setArrive(e, s.arrived));

        const anchor = world?.anchor(s.station) ?? null;
        const a = anchor ? world!.project(anchor.point) : null;
        const side = anchor?.side ?? 1;
        const header = 64;
        const title = s.title?.parentElement as HTMLElement | null;
        const tw = title?.offsetWidth ?? 0;
        const th = title?.offsetHeight ?? 0;
        const box = s.anchorEl;
        const w = box?.offsetWidth ?? 0;
        const h = box?.offsetHeight ?? 0;
        let tx: number; let ty: number; let x: number; let y: number;
        let k = 1;
        if (small) {
          // Phones: the title at the top, the book (or plaques, slips) below it, clear of
          // the stop bar.
          tx = (vw - tw) / 2;
          ty = header;
          x = (vw - w) / 2;
          y = Math.max(ty + th + 8, vh - h - 64);
        } else if (s.book) {
          // The book stands on the open side of the path, as far over as it fits, drifting
          // a little with its spot in the scene; the title sits by the tree.
          const edge = Math.max(24, vw * 0.03);
          const room = vw - tw - edge * 3;
          const home = side > 0 ? vw - w - edge : edge;
          const ax = a && a.ahead ? a.x - w / 2 : home;
          x = side > 0 ? clamp(ax, Math.max(edge, vw - w - edge - Math.max(0, room - w)), vw - w - edge) : clamp(ax, edge, Math.max(edge, room - w + edge));
          const ay = a && a.ahead ? a.y - h * 0.5 : (vh - h) / 2;
          // (Clear of the stop bar above; the book's page count sits under the book.)
          y = clamp(ay, header + 8, Math.max(header + 8, vh - h - 36));
          tx = side > 0 ? clamp((x - tw) / 2, edge, x - tw - edge) : clamp(x + w + (vw - x - w - tw) / 2, x + w + edge, vw - tw - edge);
          ty = clamp(vh * 0.36 - th / 2, header + 8, vh - th - 24);
        } else {
          // Skills and contact: the title above, the plaques or slips at their 3D place below.
          tx = (vw - tw) / 2;
          ty = header + clamp(vh * 0.04, 8, 48);
          // On shorter screens (1280x720, 1366x768) the plaques or slips are taller than
          // the room between the title and the bottom edge: they shrink to fit, as the page
          // can't scroll here.
          const room = vh - 28 - (ty + th + 8);
          if (h > room) k = Math.max(0.6, room / h);
          const sw = w * k, sh = h * k;
          x = clamp(a && a.ahead ? a.x - sw / 2 : (vw - sw) / 2, 16, vw - sw - 16);
          // (Clear of the bottom edge, like the books.)
          y = clamp(a && a.ahead ? a.y - sh * 0.4 : (vh - sh) / 2, ty + th + 8, Math.max(ty + th + 8, vh - sh - 28));
        }
        if (title) title.style.transform = `translate3d(${Math.round(tx)}px, ${Math.round(ty)}px, 0)`;
        // (Scaled from the top left: transform-origin is set in stops.css.)
        if (box) box.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)${k < 1 ? ` scale(${k.toFixed(3)})` : ''}`;
      });
    },

    warm(keep = false, done) {
      // Only the first stop from the hero: warming every book at once kept the GPU busy
      // for seconds, and a scroll in that time stuttered. Each later stop warms while
      // you are at the one before it (see appear).
      if (index === 0) warmStop(1, keep, done);
      else done?.();
    },

    textRects() {
      const out: DOMRect[] = [];
      for (const s of stops.slice(1)) {
        if (!s.el.hasAttribute('data-shown')) continue;
        if (s.title) out.push(s.title.getBoundingClientRect());
        if (s.anchorEl) out.push(s.anchorEl.getBoundingClientRect());
      }
      return out;
    },
  };
}
