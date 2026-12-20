import type { Vector3 } from 'three';
import { mountByobu, type Byobu } from './byobu';
import { createWheelGesture, swipeDirection } from './gesture';
import { mountPetalTitle, type PetalTitle } from './petaltitle';
import { setArrive } from './stopparts';
import { mountStopDots, type StopDots } from '../site/stopdots';

/**
 * The site as a series of stops along the path through the grove: the hero, each
 * project, skills, contact. One scroll gesture, swipe, Page Down or Space flies the
 * camera to the next stop; back goes back one; the side dots and the nav links jump
 * straight to any stop. Input is never held for longer than a flight: a new gesture
 * during one simply retargets it.
 *
 * Each stop (`[data-stop]`, with `data-station` = its station on the camera path) is a
 * fixed layer over the grove. On arrival its title gathers from petals, and its folding
 * screen unfolds (or its plaques swing in, or its slips flutter down); on leaving it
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
   * which would otherwise stall the first flight.
   */
  warm(): void;
}

interface Stop {
  el: HTMLElement;
  id: string;
  station: number;
  title: HTMLElement | null;
  petals: PetalTitle | null;
  anchorEl: HTMLElement | null;
  byobu: Byobu | null;
  arriveEls: HTMLElement[];
  focusEl: HTMLElement | null;
  /** When it last arrived (ms), or null while away. */
  arrivedAt: number | null;
}

/** Arrival timings, ms after the stop appears. */
const OPEN_DELAY = 250;
const OPEN_MS = 850;
const ARRIVE_MS = 1300;
const LANTERN_MS = 900;
/** Content appears this far through a flight, as the camera settles. */
const APPEAR_AT = 0.62;
/** Leaving: the content fades over this long (CSS). */
const LEAVE_MS = 380;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const smooth = (v: number) => { const k = clamp(v, 0, 1); return k * k * (3 - 2 * k); };

export function mountStops(hero: HTMLElement, host: StopsHost, options: { reducedMotion(): boolean; night(): boolean }): Stops {
  const html = document.documentElement;
  const phone = matchMedia('(max-width: 700px)');
  html.dataset.stops = '';

  const stops: Stop[] = [hero, ...document.querySelectorAll<HTMLElement>('main [data-stop], body > [data-stop]')].map((el, i) => {
    const title = el.querySelector<HTMLElement>('[data-chapter]');
    const byobuEl = el.querySelector<HTMLElement>('[data-byobu]');
    return {
      el,
      id: i === 0 ? 'top' : el.id,
      station: i === 0 ? 0 : Number(el.dataset.station),
      title,
      petals: title ? mountPetalTitle(title, { night: options.night, light: phone.matches, reducedMotion: options.reducedMotion }) : null,
      anchorEl: el.querySelector<HTMLElement>('[data-stop-anchor]'),
      byobu: byobuEl ? mountByobu(byobuEl) : null,
      arriveEls: [...el.querySelectorAll<HTMLElement>('[data-ema], [data-slips]')],
      focusEl: el.querySelector<HTMLElement>('h1, h2'),
      arrivedAt: null,
    };
  });
  for (const s of stops.slice(1)) {
    s.petals?.reset();
    s.byobu?.setOpen(0);
    s.arriveEls.forEach((e) => setArrive(e, 0));
  }

  let index = 0;
  let flying = false;
  let timers: number[] = [];
  const header = document.querySelector<HTMLElement>('.site-header');
  const dotsEl = document.querySelector<HTMLElement>('[data-stop-dots]');
  const dots: StopDots | null = dotsEl ? mountStopDots(dotsEl, { onSelect: (i) => go(i, undefined, true) }) : null;

  const calm = () => options.reducedMotion();

  function appear(i: number, now: number) {
    const s = stops[i];
    if (i === 0) return;
    s.el.dataset.shown = '';
    s.arrivedAt = now;
    s.byobu?.go(0);
    if (calm()) {
      s.byobu?.setOpen(1);
      s.arriveEls.forEach((e) => setArrive(e, 1));
    }
    // The petals gather where the title will stand: wait until it has been placed.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (s.arrivedAt !== null && s.el.hasAttribute('data-shown')) void s.petals?.play();
    }));
  }

  function leave(i: number) {
    const s = stops[i];
    if (i === 0) return;
    delete s.el.dataset.shown;
    const left = s.arrivedAt;
    // (Its own timer: a new move during the flight mustn't cancel this stop's clean-up.)
    window.setTimeout(() => {
      if (s.el.hasAttribute('data-shown') || s.arrivedAt !== left) return;
      s.arrivedAt = null;
      s.petals?.reset();
      s.byobu?.setOpen(0);
      s.arriveEls.forEach((e) => setArrive(e, 0));
    }, LEAVE_MS + 50);
  }

  function mark(i: number) {
    stops.forEach((s, k) => s.el.toggleAttribute('data-current', k === i));
    dots?.setCurrent(i);
    if (header) header.toggleAttribute('data-hidden', i === 0);
    html.dataset.stop = stops[i].id;
    const hash = i === 0 ? location.pathname + location.search : `#${stops[i].id}`;
    history.replaceState(null, '', hash);
  }

  function go(target: number, how?: Travel, focus = false) {
    const to = clamp(Math.round(target), 0, stops.length - 1);
    if (to === index && !flying) {
      if (focus) stops[to].focusEl?.focus({ preventScroll: true });
      return;
    }
    if (to === index) return;
    const from = index;
    const mode: Travel = how ?? (calm() ? 'calm' : 'flight');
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
    if (Math.abs(e.deltaX) > Math.abs(dy)) return; // sideways: the folding screen's business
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
        const byobu = stops[index].byobu;
        if (!byobu || target?.closest('[data-byobu]')) return;
        if (e.key === 'ArrowRight' ? byobu.next() : byobu.prev()) e.preventDefault();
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
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = (e.target as Element).closest<HTMLAnchorElement>('a[href^="#"]');
    if (!a || a.closest('[data-stop-dots]')) return;
    const i = stopFor(decodeURIComponent(a.hash.slice(1)));
    if (i < 0) return;
    e.preventDefault();
    go(i, undefined, true);
  });
  addEventListener('hashchange', () => {
    const i = stopFor(decodeURIComponent(location.hash.slice(1)));
    if (i >= 0) go(i);
  });

  // Keyboard users tabbing into a stop that isn't showing: go there.
  document.addEventListener('focusin', (e) => {
    const i = stops.findIndex((s) => s.el.contains(e.target as Node));
    if (i >= 0 && i !== index) go(i);
  });

  // Arriving with a link to a stop (#stealth, #contact): start there.
  const start = stopFor(decodeURIComponent(location.hash.slice(1)));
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
        if (!calm()) {
          s.byobu?.setOpen(smooth((t - OPEN_DELAY) / OPEN_MS));
          s.arriveEls.forEach((e) => setArrive(e, smooth(t / ARRIVE_MS)));
        }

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
        if (small) {
          // Phones: the title at the top, the screen (or plaques, slips) below it.
          tx = (vw - tw) / 2;
          ty = header;
          x = (vw - w) / 2;
          y = Math.max(ty + th + 12, vh - h - 16);
        } else if (s.byobu) {
          // The screen stands on the open side of the path; the title sits by the tree.
          const half = vw / 2;
          const lo = side > 0 ? half - w * 0.1 : 24;
          const hi = side > 0 ? vw - w - 24 : half - w * 0.9;
          const ax = a && a.ahead ? a.x - w / 2 : (lo + hi) / 2;
          x = clamp(ax, Math.min(lo, hi), Math.max(lo, hi));
          const ay = a && a.ahead ? a.y - h * 0.55 : (vh - h) / 2;
          y = clamp(ay, header + 8, vh - h - 16);
          tx = side > 0 ? clamp(half / 2 - tw / 2, 24, x - tw - 24) : clamp(half + half / 2 - tw / 2, x + w + 24, vw - tw - 24);
          ty = clamp(vh * 0.36 - th / 2, header + 8, vh - th - 24);
        } else {
          // Skills and contact: the title above, the plaques or slips at their 3D place below.
          tx = (vw - tw) / 2;
          ty = header + clamp(vh * 0.04, 8, 48);
          x = clamp(a && a.ahead ? a.x - w / 2 : (vw - w) / 2, 16, vw - w - 16);
          y = clamp(a && a.ahead ? a.y - h * 0.4 : (vh - h) / 2, ty + th + 8, Math.max(ty + th + 8, vh - h - 16));
        }
        if (title) title.style.transform = `translate3d(${Math.round(tx)}px, ${Math.round(ty)}px, 0)`;
        if (box) box.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
      });
    },

    warm() {
      if (index !== 0 || html.hasAttribute('data-warming')) return;
      html.dataset.warming = '';
      let frames = 4;
      const tick = () => {
        if (--frames > 0 && index === 0) requestAnimationFrame(tick);
        else delete html.dataset.warming;
      };
      requestAnimationFrame(tick);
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
