import './textfx.css';
import { createPetals } from './petals';
import { createRipple } from './ripple';

export function isTap(elapsed: number, dx: number, dy: number): boolean {
  return elapsed >= 0 && elapsed <= 250 && Math.hypot(dx, dy) < 10;
}

export function heroLight(seam: number, width: number, x: number): string {
  return x > seam * width ? '255 170 90' : '255 214 140';
}

function splitTitle(root: HTMLElement) {
  const doc = root.ownerDocument;
  const original = [...root.childNodes];
  const label = root.getAttribute('aria-label');
  const text = root.textContent ?? '';
  const content = doc.createDocumentFragment();
  let index = 0;
  for (const token of text.split(/(\s+)/)) {
    if (!token.trim()) {
      content.append(token);
      continue;
    }
    const word = doc.createElement('span');
    word.className = 'fx-word';
    word.setAttribute('aria-hidden', 'true');
    for (const character of token) {
      const letter = doc.createElement('span');
      letter.dataset.fxLetter = '';
      letter.dataset.fxIndex = String(index++);
      letter.textContent = character;
      word.append(letter);
    }
    content.append(word);
  }
  root.setAttribute('aria-label', text);
  root.replaceChildren(content);
  return () => {
    root.replaceChildren(...original);
    if (label === null) root.removeAttribute('aria-label');
    else root.setAttribute('aria-label', label);
  };
}

type Frame = (now: number) => boolean;

export function mountTextFx(doc: Document = document): () => void {
  if (!doc.defaultView) return () => {};
  const win = doc.defaultView;
  const motion = win.matchMedia?.('(prefers-reduced-motion: reduce)');
  const dark = win.matchMedia?.('(prefers-color-scheme: dark)');
  const pageRoots: HTMLElement[] = [];
  const listeners = new win.AbortController();
  const options = { passive: true, signal: listeners.signal };
  const petals = createPetals(doc);
  const active = new Set<Frame>();
  let frame: number | undefined;

  function tick(now: number) {
    for (const update of active) {
      if (!update(now)) active.delete(update);
    }
    frame = active.size ? win.requestAnimationFrame(tick) : undefined;
  }

  function mount(root: HTMLElement) {
    const restore = root.dataset.fx === 'title' ? splitTitle(root) : undefined;
    const hero = root.closest<HTMLElement>('[data-hero]');
    if (!hero) pageRoots.push(root);
    const ripple = createRipple(root);
    const light = doc.createElement('span');
    const spot = doc.createElement('span');
    light.className = 'fx-light';
    light.setAttribute('aria-hidden', 'true');
    light.append(spot);
    root.append(light);

    let box: DOMRect;
    let heroBox: DOMRect | undefined;
    let seam = 0.5;
    let pageTop = 0;
    let top = 0;
    let pointer: PointerEvent | undefined;
    let down: PointerEvent | undefined;
    let tapStart: number | undefined;
    let fade: number | undefined;
    let moved = false;
    let colour = '';

    function locate() {
      box = root.getBoundingClientRect();
      top = box.top;
      pageTop = top + win.scrollY;
    }

    function measure() {
      locate();
      heroBox = hero?.getBoundingClientRect();
      if (hero) seam = parseFloat(win.getComputedStyle(hero).getPropertyValue('--seam'));
      if (!motion?.matches) ripple.measure(box);
    }

    function tint(x: number) {
      if (!hero || !heroBox) return;
      // The hero writes the moving seam inline throughout a crossing.
      const live = parseFloat(hero.style.getPropertyValue('--seam'));
      const next = heroLight(Number.isFinite(live) ? live : seam, heroBox.width, x - heroBox.left);
      if (colour === next) return;
      colour = next;
      spot.style.setProperty('--fx-glow', colour);
    }

    function update(now: number) {
      const hovering = !!pointer && tapStart === undefined;
      let x = 0;
      let y = 0;
      if (pointer) {
        x = pointer.clientX - box.left;
        y = tapStart === undefined ? pointer.clientY - top : pointer.pageY - pageTop;
        tint(pointer.clientX);
        spot.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`;
        if (moved && root.dataset.fx === 'name') {
          const from = ripple.nearest(x, y);
          if (from) petals.release(box.left + from.x, top + from.y, now, !hovering);
        }
        moved = false;
      }
      const animating = ripple.update(now, x, y, hovering, tapStart);
      if (!animating && !hovering) {
        pointer = undefined;
        tapStart = undefined;
      }
      return animating || (hovering && !!hero?.hasAttribute('data-transitioning'));
    }

    function schedule() {
      active.add(update);
      frame ??= win.requestAnimationFrame(tick);
    }

    function show(event: PointerEvent, tap = false) {
      win.clearTimeout(fade);
      measure();
      pointer = event;
      tapStart = tap ? win.performance.now() : undefined;
      moved = tap;
      if (motion?.matches) tint(event.clientX);
      else schedule();
      light.style.opacity = '1';
      if (tap) {
        fade = win.setTimeout(() => {
          light.style.opacity = '0';
          if (motion?.matches) pointer = undefined;
        }, 320);
      }
    }

    root.addEventListener('pointerenter', (event) => {
      if (event.pointerType === 'mouse') show(event);
    }, options);
    root.addEventListener('pointerleave', (event) => {
      if (event.pointerType !== 'mouse' || tapStart !== undefined) return;
      pointer = undefined;
      light.style.opacity = '0';
      if (!motion?.matches) schedule();
    }, options);
    root.addEventListener('pointermove', (event) => {
      if (down?.pointerId === event.pointerId && !validTap(down, event)) down = undefined;
      if (event.pointerType !== 'mouse' || motion?.matches || !pointer || tapStart !== undefined) return;
      pointer = event;
      moved = true;
      schedule();
    }, options);

    function validTap(start: PointerEvent, event: PointerEvent) {
      return isTap(event.timeStamp - start.timeStamp, event.clientX - start.clientX, event.clientY - start.clientY);
    }

    root.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'touch' || event.pointerType === 'pen') down = event;
    }, options);
    root.addEventListener('pointercancel', () => { down = undefined; }, options);
    root.addEventListener('pointerup', (event) => {
      if (down?.pointerId !== event.pointerId) return;
      if (validTap(down, event)) show(event, true);
      down = undefined;
    }, options);

    win.addEventListener('resize', () => {
      if (!pointer || motion?.matches) return;
      measure();
      schedule();
    }, options);
    win.addEventListener('scroll', () => {
      if (!pointer || tapStart !== undefined || motion?.matches) return;
      top = pageTop - win.scrollY;
      schedule();
    }, options);

    // A stationary cursor can enter a title while its reveal is still translating it.
    function afterEntrance(event: Event) {
      if (event.target !== root || !pointer || tapStart !== undefined || motion?.matches) return;
      locate();
      schedule();
    }
    root.addEventListener('transitionend', afterEntrance, options);
    root.addEventListener('animationend', afterEntrance, options);

    function reset() {
      win.clearTimeout(fade);
      ripple.reset();
      spot.style.transform = '';
      if (tapStart !== undefined) pointer = undefined;
      tapStart = undefined;
      if (!pointer) light.style.opacity = '0';
    }
    return {
      motionChanged() {
        reset();
        if (pointer) show(pointer);
      },
      dispose() {
        reset();
        if (!hero) root.classList.remove('fx-day');
        light.remove();
        restore?.();
      },
    };
  }

  const roots = Array.from(doc.querySelectorAll<HTMLElement>('[data-fx]'), mount);
  function syncTheme() {
    const theme = doc.documentElement.dataset.theme;
    const day = theme === undefined ? !dark?.matches : theme === 'day';
    for (const root of pageRoots) root.classList.toggle('fx-day', day);
  }
  const themeObserver = new win.MutationObserver(syncTheme);
  themeObserver.observe(doc.documentElement, { attributeFilter: ['data-theme'] });
  dark?.addEventListener?.('change', syncTheme);
  syncTheme();

  function stop() {
    if (frame !== undefined) win.cancelAnimationFrame(frame);
    frame = undefined;
    active.clear();
    petals.clear();
  }
  const onMotionChange = () => {
    stop();
    for (const root of roots) root.motionChanged();
  };
  motion?.addEventListener?.('change', onMotionChange);
  return () => {
    listeners.abort();
    themeObserver.disconnect();
    dark?.removeEventListener?.('change', syncTheme);
    motion?.removeEventListener?.('change', onMotionChange);
    stop();
    for (const root of roots) root.dispose();
  };
}
