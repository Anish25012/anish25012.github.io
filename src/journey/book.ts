export interface BookOptions {
  /** Called after the current spread changes. */
  onChange?(index: number, count: number): void;
}

export interface Book {
  readonly count: number;
  readonly index: number;
  go(index: number): void;
  next(): boolean;
  prev(): boolean;
  setOpen(amount: number): void;
  destroy(): void;
}

const clamp = (value: number) => Math.min(1, Math.max(0, value));

function face(source: Element | null, side: string) {
  const copy = source?.cloneNode(true) as HTMLElement | undefined ?? document.createElement('div');
  copy.classList.add('book__face', side);
  for (const node of [copy, ...copy.querySelectorAll('[id], [data-active], [data-story-panel], [data-demo]')]) {
    for (const attribute of ['id', 'data-active', 'data-story-panel', 'data-demo']) {
      node.removeAttribute(attribute);
    }
  }
  copy.setAttribute('data-book-clone', '');
  copy.setAttribute('aria-hidden', 'true');
  copy.setAttribute('inert', '');
  return copy;
}

function makeLeaf(from: HTMLElement, to: HTMLElement, forward: boolean, i = 0, count = 1) {
  const leaf = document.createElement('div');
  leaf.className = 'book__leaf';
  leaf.toggleAttribute('data-backwards', !forward);
  const front = i === 0 ? from.querySelector(forward ? '.book__copy' : '.book__painting') : null;
  const back = i === count - 1 ? to.querySelector(forward ? '.book__painting' : '.book__copy') : null;
  leaf.append(face(front, 'book__front'), face(back, 'book__back'));
  return leaf;
}

/** The pictures of a fold given to the browser (see turn(): it moves between them in
    straight lines, at most a third of a pixel off the true path at a page's far edge). */
const TURN_STEPS = 60;

/** After a page has landed, the pages either side are made ready this much later (ms):
    once its heading has been written (book.css: 300 ms after the landing). */
const AFTER_TURN = 400;

/** How far a page's text may be tightened to fit its page (book.css, [data-fit]). */
const FIT_LEVELS = 5;

/**
 * A page whose text is taller than the page would show a scrollbar. It is tightened one
 * step at a time until it fits: spacing first (levels 1 and 2), then slightly smaller
 * type (3 and 4). Pages that fit are left exactly as they are.
 */
export function fitPage(spread: HTMLElement) {
  // (data-tightest, on the page: the last level also gives the text more of a phone's
  // page, book.css.)
  spread.removeAttribute('data-tightest');
  for (const copy of spread.querySelectorAll<HTMLElement>('.book__copy')) {
    copy.removeAttribute('data-fit');
    for (let level = 1; level <= FIT_LEVELS && copy.scrollHeight > copy.clientHeight; level++) {
      copy.dataset.fit = String(level);
      if (level === FIT_LEVELS) spread.setAttribute('data-tightest', '');
    }
  }
}

/** What on a page can be reached: followed, pressed, typed in or given focus. */
const REACHABLE = 'a[href], button, input, select, textarea, summary, iframe, audio[controls], video[controls], [tabindex], [contenteditable]';

/**
 * Puts a page out of reach, or back within it. Out of reach, the whole page is hidden from
 * assistive technology and its parts are inert, except a painting with nothing in it to
 * reach: a painting is thousands of shapes, and switching `inert` on it restyles every
 * one (50 to 90 ms on a laptop, which fell just as a turned page landed).
 */
function reach(spread: HTMLElement, on: boolean) {
  if (on) spread.removeAttribute('aria-hidden');
  else spread.setAttribute('aria-hidden', 'true');
  for (const part of spread.children) {
    if (on) part.removeAttribute('inert');
    else if (!part.matches('.book__painting') || part.querySelector(REACHABLE)) part.setAttribute('inert', '');
  }
}

/** The two real spreads lie flat. Only the faces crossing the spine need copies. */
function turn(pages: HTMLElement, from: HTMLElement, to: HTMLElement, delta: number,
  reduced: boolean, slide: boolean, prepared: HTMLElement | undefined, onFinish: () => void) {
  const forward = delta > 0;
  const direction = Math.sign(delta);
  const leaves: HTMLElement[] = [];
  const shade = document.createElement('div');
  from.dataset.departing = reduced || slide ? 'whole' : forward ? 'right' : 'left';
  to.dataset.arriving = '';

  if (!reduced && !slide) {
    shade.className = 'book__shade';
    pages.append(shade);
    // Stagger up to three leaves for longer jumps. The inner faces are blank.
    const count = Math.min(3, Math.abs(delta));
    for (let i = 0; i < count; i++) {
      const leaf = prepared ?? makeLeaf(from, to, forward, i, count);
      if (prepared) delete leaf.dataset.bookPrepared;
      else pages.append(leaf);
      leaves.push(leaf);
    }
  }

  let progress = 0;
  let frame = 0;
  let running: Animation[] = [];
  const shadeAt = (p: number) => ({
    opacity: String(Math.sin(Math.PI * p)),
    transform: `translateX(${direction * (0.5 - p) * 80}%)`,
  });
  const leafAt = (p: number, i: number) =>
    `rotateY(${-direction * 180 * clamp(p * (1 + 0.18 * (leaves.length - 1)) - 0.18 * i)}deg)`;
  function draw(p: number) {
    progress = p;
    if (reduced || slide) {
      from.style.opacity = String(1 - p);
      if (!reduced) from.style.transform = `translateX(${-direction * 24 * p}%)`;
      return;
    }
    Object.assign(shade.style, shadeAt(p));
    leaves.forEach((leaf, i) => { leaf.style.transform = leafAt(p, i); });
  }

  let finished = false;
  function finish() {
    if (finished) return;
    finished = true;
    cancelAnimationFrame(frame);
    running.forEach(animation => animation.cancel());
    running = [];
    from.style.removeProperty('opacity');
    from.style.removeProperty('transform');
    delete from.dataset.departing;
    delete to.dataset.arriving;
    shade.remove();
    leaves.forEach(leaf => leaf.remove());
    onFinish();
  }

  function settle(end: 0 | 1) {
    const start = progress;
    const duration = (reduced ? 180 : slide ? 280 : 650) * Math.abs(end - start);
    if (!duration) return finish();
    const eased = (t: number) => start + (end - start) * t * t * (3 - 2 * t);
    // The fold is handed to the browser whole, where it can take it: the same path, as
    // TURN_STEPS pictures it moves between in straight lines. It then runs beside the
    // page's own work instead of waiting for it. (Set from here frame by frame, each new
    // angle made the browser sort the page's layers again and redraw both faces of the
    // turning leaf: 20 to 40 ms a frame on built-in graphics, a turn at 25 frames a second.)
    if (!reduced && !slide && typeof shade.animate === 'function') {
      const path = <T>(at: (p: number) => T) => Array.from({ length: TURN_STEPS + 1 }, (_, k) => at(eased(k / TURN_STEPS)));
      const timing = { duration, fill: 'both', easing: 'linear' } as const;
      running = [
        shade.animate(path(shadeAt), timing),
        ...leaves.map((leaf, i) => leaf.animate(path(p => ({ transform: leafAt(p, i) })), timing)),
      ];
      progress = end;
      // (Cancelled, by finish() itself when a turn is cut short: nothing more to do.)
      void running[0].finished.then(finish, () => undefined);
      return;
    }
    const time = performance.now();
    function tick(now: number) {
      const t = clamp((now - time) / duration);
      if (t === 1) return finish();
      draw(start + (end - start) * t * t * (3 - 2 * t));
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
  }

  draw(0);
  return { draw, settle, finish };
}

export function mountBook(el: HTMLElement, options: BookOptions = {}): Book {
  const spreads = [...el.querySelectorAll<HTMLElement>('[data-book-spread]')];
  const count = spreads.length;
  const pages = el.querySelector<HTMLElement>('.book__pages') ?? el;
  const previous = el.querySelector<HTMLButtonElement>('[data-book-prev]');
  const next = el.querySelector<HTMLButtonElement>('[data-book-next]');
  const counter = el.querySelector<HTMLElement>('[data-book-count]');
  const enabled = document.documentElement.hasAttribute('data-stops');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const controller = new AbortController();
  const { signal } = controller;
  let index = 0;
  let amount = 1;
  let animation: ReturnType<typeof turn> | undefined;
  let pointer: PointerEvent | undefined;
  let corner = 0;
  let width = 0;
  let moved = false;
  let touch: Touch | undefined;

  const slide = matchMedia('(max-width: 700px)');
  const prepared = new Map<number, HTMLElement>();
  let cancelIdle: (() => void) | undefined;
  /** The pages already fitted at this size (see fitPage). */
  const fitted = new Set<HTMLElement>();
  /** The fonts arrived in the middle of a turn: the pages are fitted again as soon as it ends. */
  let refit = false;
  const fit = (spread: HTMLElement) => {
    if (fitted.has(spread)) return;
    fitPage(spread);
    // (Only a page that is laid out can be measured: a hidden one is tried again later.)
    if (spread.querySelector<HTMLElement>('.book__copy')?.clientHeight) fitted.add(spread);
  };

  /** `keep`: a page about to be turned to stays primed (its paintings made ready, but still: see book.css). */
  function clearPrepared(keep?: HTMLElement) {
    cancelIdle?.();
    cancelIdle = undefined;
    for (const leaf of prepared.values()) leaf.remove();
    prepared.clear();
    for (const spread of spreads) {
      delete spread.dataset.nearby;
      if (spread !== keep) delete spread.dataset.primed;
    }
  }

  function schedule(delay = 0) {
    // (Only once the book lies open: a font arriving or the window changing shape while
    // the cover is still lifting must not start this in the middle of the opening.)
    if (!enabled || signal.aborted || amount < 1 || animation || cancelIdle || prepared.size ||
        spreads.some(s => s.hasAttribute('data-nearby')) || typeof requestAnimationFrame !== 'function') return;
    if (delay) {
      const id = window.setTimeout(() => { cancelIdle = undefined; schedule(); }, delay);
      cancelIdle = () => window.clearTimeout(id);
      return;
    }
    // Only the fold has leaves to copy; a slide or a fade still has its pages fitted.
    const fold = !motion.matches && !slide.matches;
    // One neighbour at a time (the page ahead first), so that no single step holds a
    // frame up for long on a slow machine.
    const targets = [index + 1, index - 1].filter(target => spreads[target]);
    function prepare() {
      cancelIdle = undefined;
      fit(spreads[index]);
      const target = targets.shift();
      if (target === undefined) return;
      // (Rendered, though hidden, so it can be measured: fitted before the copy is made.
      // Primed: its paintings' moving parts are made ready now, and wait: book.css.)
      spreads[target].dataset.nearby = '';
      spreads[target].dataset.primed = '';
      fit(spreads[target]);
      if (fold) {
        const leaf = makeLeaf(spreads[index], spreads[target], target > index);
        leaf.dataset.bookPrepared = '';
        pages.append(leaf);
        prepared.set(target, leaf);
      }
      if (targets.length) wait();
    }
    function wait() {
      if (typeof requestIdleCallback === 'function') {
        // (With a time limit: a slow machine, the one that needs this most, is never idle
        // while the 3D world is drawing.)
        const id = requestIdleCallback(prepare, { timeout: 600 });
        cancelIdle = () => cancelIdleCallback(id);
      } else {
        const id = window.setTimeout(prepare, 200);
        cancelIdle = () => window.clearTimeout(id);
      }
    }
    wait();
  }

  // A prepared leaf is a copy: if a page's content changes afterwards (a story scene, a
  // demo), it is thrown away and made again once the page has been quiet for a moment.
  let quiet = 0;
  if (enabled && typeof MutationObserver === 'function') {
    const watch = new MutationObserver(records => {
      if (!prepared.size && !cancelIdle) return;
      // (Not the book's own doing: a spread's state, or a page being fitted.)
      if (records.every(r => spreads.includes(r.target as HTMLElement) || r.attributeName === 'data-fit' || r.attributeName === 'inert')) return;
      clearPrepared();
      window.clearTimeout(quiet);
      quiet = window.setTimeout(schedule, 600);
    });
    for (const spread of spreads) watch.observe(spread, { subtree: true, childList: true, attributes: true, characterData: true });
    signal.addEventListener('abort', () => { watch.disconnect(); window.clearTimeout(quiet); });
  }

  function startTurn(target: number) {
    const leaf = prepared.get(target);
    prepared.delete(target);
    const to = spreads[target];
    // The page being turned to holds its paintings still until it has landed (book.css):
    // they start to move when the page is there to be seen, not under the turning leaf.
    to.dataset.primed = '';
    clearPrepared(to);
    // (Turned to before it could be fitted in an idle moment: fitted now, while hidden.)
    if (!fitted.has(to)) {
      to.dataset.nearby = '';
      fit(to);
      delete to.dataset.nearby;
    }
    return turn(pages, spreads[index], to, target - index, motion.matches, slide.matches, leaf, () => {
      animation = undefined;
      delete to.dataset.primed;
      // (Not at once: the page's heading is still being written, book.css. Drawing the
      // next page's painting keeps built-in graphics busy for 0.2 to 0.4 s. Unless the
      // fonts arrived during the turn: the page now being read is in wider type than it
      // was fitted for, and is fitted again in the next free moment.)
      schedule(refit ? 0 : AFTER_TURN);
      refit = false;
    });
  }

  function render() {
    const focus = document.activeElement;
    const transfer = enabled && spreads.some((spread, i) => i !== index && spread.contains(focus));
    spreads.forEach((spread, i) => {
      spread.toggleAttribute('data-active', i === index);
      // Only the page being read is within reach (cheap to switch: see reach()).
      if (enabled) reach(spread, i === index);
    });
    el.toggleAttribute('data-first', enabled && !index);
    el.toggleAttribute('data-last', enabled && index >= count - 1);
    if (counter) counter.textContent = `Page ${count ? index + 1 : 0} of ${count}`;
    if (previous) previous.disabled = !index;
    if (next) next.disabled = index >= count - 1;
    if (transfer || (focus === previous && previous?.disabled) || (focus === next && next?.disabled)) {
      (next?.disabled ? previous : next)?.focus({ preventScroll: true });
    }
  }

  function interrupt() {
    if (pointer && el.hasPointerCapture?.(pointer.pointerId)) el.releasePointerCapture(pointer.pointerId);
    pointer = undefined;
    touch = undefined;
    animation?.finish();
    animation = undefined;
  }

  function change(target: number, dragging = false) {
    if (signal.aborted || target === index || !spreads[target]) return false;
    if (!dragging) {
      interrupt();
      if (enabled && amount > 0) {
        animation = startTurn(target);
      }
    }
    index = target;
    render();
    animation?.settle(1);
    if (!enabled) spreads[index].scrollIntoView?.({ block: 'nearest' });
    options.onChange?.(index, count);
    return true;
  }

  function setOpen(value: number) {
    if (!enabled || signal.aborted) return;
    amount = clamp(value);
    // (A turn in flight ends at once if the book starts to close under it: the leaf's two
    // faces do not fade with the pages, book.css.)
    if (amount < 1 && animation) interrupt();
    // The page the book opens at is fitted as the cover starts to lift, before it shows.
    if (amount) fit(spreads[index]);
    // The pages either side are prepared once the book lies open, not while it is opening:
    // laying out a hidden page and copying its leaf took 60 to 80 ms each on built-in
    // graphics, and the cover caught twice on its way round.
    if (amount >= 1) schedule();
    else if (!amount) clearPrepared();
    const open = motion.matches ? Number(amount > 0) : amount;
    if (el.style.getPropertyValue('--book-open') !== String(open)) el.style.setProperty('--book-open', String(open));
    el.toggleAttribute('data-open', open === 1);
  }

  const api: Book = {
    count,
    get index() { return index; },
    go(i) { change(Math.max(0, Math.min(count - 1, Math.round(i)))); },
    next() { return change(index + 1); },
    prev() { return change(index - 1); },
    setOpen,
    destroy() {
      controller.abort();
      clearPrepared();
      interrupt();
      spreads.forEach(spread => {
        if (enabled) reach(spread, true);
        spread.removeAttribute('data-active');
        spread.removeAttribute('data-tightest');
      });
      el.removeAttribute('data-first');
      el.removeAttribute('data-last');
      el.removeAttribute('data-open');
      el.style.removeProperty('--book-open');
    },
  };

  render();
  if (!enabled) return api;
  setOpen(amount);
  function resetTurn() {
    interrupt();
    clearPrepared();
    setOpen(amount);
  }
  // (And once more when the fonts are in: the page's own type is wider than the stand-in.)
  void document.fonts?.ready.then(() => {
    if (signal.aborted) return;
    fitted.clear();
    // (In the middle of a turn the pages are left alone: they are fitted again as it ends.)
    if (animation) { refit = true; return; }
    if (amount) fit(spreads[index]);
    clearPrepared();
    schedule();
  });
  motion.addEventListener?.('change', resetTurn, { signal });
  // A page that fitted may not after a resize (and the other way round): fit them again.
  if (typeof ResizeObserver === 'function') {
    let first = true;
    const sizes = new ResizeObserver(() => {
      if (first) { first = false; return; }
      fitted.clear();
      if (animation) return;
      clearPrepared();
      schedule();
    });
    sizes.observe(pages);
    signal.addEventListener('abort', () => sizes.disconnect());
  }
  slide.addEventListener?.('change', resetTurn, { signal });

  // A departing page is still displayed and not yet inert: it takes no clicks.
  el.addEventListener('click', event => {
    if (event.target instanceof Element && event.target.closest('[data-departing]')) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, { capture: true, signal });

  el.addEventListener('focusin', event => {
    if (event.target instanceof Element && event.target.closest('[data-departing]')) {
      (next?.disabled ? previous : next)?.focus({ preventScroll: true });
    }
  }, { signal });

  el.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable]')) return;
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      if (event.key === 'ArrowRight') api.next();
      else api.prev();
    }
  }, { signal });

  function cornerAt(target: EventTarget | null) {
    if (!(target instanceof Element)) return 0;
    const side = target.closest<HTMLElement>('[data-book-corner]')?.dataset.bookCorner;
    return side === 'next' ? 1 : side === 'prev' ? -1 : 0;
  }

  el.addEventListener('click', event => {
    if (event.defaultPrevented || !(event.target instanceof Element) || (moved && event.detail)) return;
    if (event.target.closest('[data-book-next]')) api.next();
    else if (event.target.closest('[data-book-prev]')) api.prev();
    else if (!event.target.closest('a, button, input, select, textarea, [contenteditable]')) {
      change(index + cornerAt(event.target));
    }
  }, { signal });

  function swipe(dx: number, dy: number) {
    if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy)) {
      moved = true;
      change(index - Math.sign(dx));
    }
  }

  // Capture only the corners. The rest of the page retains native selection and vertical pan.
  el.addEventListener('pointerdown', event => {
    if (event.button !== 0 || event.isPrimary === false) return;
    moved = false;
    corner = cornerAt(event.target);
    if (corner && spreads[index + corner]) {
      interrupt();
      width = pages.getBoundingClientRect().width || el.getBoundingClientRect().width || 1;
      el.setPointerCapture?.(event.pointerId);
    } else {
      corner = 0;
      if (event.pointerType !== 'touch') return;
    }
    pointer = event;
  }, { signal });

  function track(event: PointerEvent) {
    if (!pointer) return 0;
    const dx = event.clientX - pointer.clientX;
    const dy = event.clientY - pointer.clientY;
    if (Math.max(Math.abs(dx), Math.abs(dy)) > 5) moved = true;
    const p = clamp(-corner * dx / width);
    if (!moved || Math.abs(dx) < Math.abs(dy)) return 0;
    animation ??= startTurn(index + corner);
    animation.draw(p);
    return p;
  }

  el.addEventListener('pointermove', event => {
    if (corner && pointer?.pointerId === event.pointerId) track(event);
  }, { signal });
  el.addEventListener('pointerup', event => {
    if (!pointer || pointer.pointerId !== event.pointerId) return;
    const start = pointer;
    const progress = corner ? track(event) : 0;
    pointer = undefined;
    if (corner) {
      if (!moved || progress > 0.5) change(index + corner, moved);
      else animation?.settle(0);
      moved = true; // Ignore the compatibility click after pointer capture.
    } else if (!touch) {
      swipe(event.clientX - start.clientX, event.clientY - start.clientY);
    }
  }, { signal });
  el.addEventListener('pointercancel', event => {
    if (pointer?.pointerId !== event.pointerId) return;
    pointer = undefined;
    if (corner) animation?.settle(0);
  }, { signal });

  el.addEventListener('touchstart', event => {
    touch = event.touches.length === 1 && !cornerAt(event.target) ? event.touches[0] : undefined;
  }, { passive: true, signal });
  el.addEventListener('touchend', event => {
    const end = event.changedTouches[0];
    if (touch && end) swipe(end.clientX - touch.clientX, end.clientY - touch.clientY);
    touch = undefined;
  }, { passive: true, signal });
  el.addEventListener('touchcancel', () => { touch = undefined; }, { passive: true, signal });
  return api;
}
