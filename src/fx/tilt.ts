import './tilt.css';

interface Tilt {
  x: number;
  y: number;
  on: number;
}

const rest: Tilt = { x: 50, y: 50, on: 0 };

function percentage(offset: number, size: number) {
  return size > 0 ? Math.max(0, Math.min(100, offset / size * 100)) : 50;
}

function clear(el: HTMLElement) {
  for (const name of ['--tilt-x', '--tilt-y', '--glow-x', '--glow-y', '--tilt-on']) {
    el.style.removeProperty(name);
  }
}

/** Derive both angles from the eased glow so the light and tilt stay in sync. */
function draw(el: HTMLElement, { x, y, on }: Tilt) {
  el.style.setProperty('--tilt-x', String((50 - y) / 10));
  el.style.setProperty('--tilt-y', String((x - 50) / 10));
  el.style.setProperty('--glow-x', `${x}%`);
  el.style.setProperty('--glow-y', `${y}%`);
  el.style.setProperty('--tilt-on', String(on));
}

/** Follow one illustration while any previous ones ease back to rest. */
export function mountTilt(doc: Document = document): () => void {
  if (!doc.defaultView?.matchMedia) return () => {};
  const win = doc.defaultView;
  if (!win.requestAnimationFrame || !win.cancelAnimationFrame) return () => {};
  const mouse = win.matchMedia('(hover: hover) and (pointer: fine)');
  const motion = win.matchMedia('(prefers-reduced-motion: reduce)');
  if (!mouse?.addEventListener || !motion?.addEventListener) return () => {};

  const states = new Map<HTMLElement, Tilt>();
  let active: HTMLElement | null = null;
  let pending: PointerEvent | null = null;
  let target = rest;
  let frame: number | undefined;

  function schedule() {
    frame ??= win.requestAnimationFrame(tick);
  }

  function tick() {
    frame = undefined;
    // Measure once for the latest pointer position, before any style writes.
    if (active && pending) {
      const { left, top, width, height } = active.getBoundingClientRect();
      target = {
        x: percentage(pending.clientX - left, width),
        y: percentage(pending.clientY - top, height),
        on: 1,
      };
      pending = null;
      if (!states.has(active)) states.set(active, { ...rest });
    }

    for (const [el, state] of states) {
      const to = el === active ? target : rest;
      const dx = to.x - state.x;
      const dy = to.y - state.y;
      const change = to.on - state.on;
      if (Math.max(Math.abs(dx), Math.abs(dy), Math.abs(change)) < 0.01) {
        if (el !== active) {
          clear(el);
          states.delete(el);
          continue;
        }
        Object.assign(state, to);
      } else {
        state.x += dx * 0.12;
        state.y += dy * 0.12;
        state.on += change * 0.12;
        schedule();
      }
      draw(el, state);
    }
  }

  function picture(target: EventTarget | null) {
    return target instanceof win.Element ? target.closest<HTMLElement>('[data-tilt]') : null;
  }

  function track(event: PointerEvent) {
    if (event.pointerType !== 'mouse' || !mouse.matches || motion.matches) return;
    const next = picture(event.target);
    if (!next && !active) return;
    active = next;
    pending = next ? event : null;
    schedule();
  }

  function leave(event: PointerEvent) {
    if (event.pointerType !== 'mouse' || !active) return;
    if (event.type === 'pointerleave') {
      if (event.target !== active && event.target !== doc) return;
    } else if (picture(event.target) !== active) return;
    if (picture(event.relatedTarget) === active) return;
    active = null;
    pending = null;
    schedule();
  }

  function reset() {
    if (frame !== undefined) win.cancelAnimationFrame(frame);
    frame = undefined;
    active = null;
    pending = null;
    for (const el of states.keys()) clear(el);
    states.clear();
  }

  const listeners = new win.AbortController();
  const options = { passive: true, signal: listeners.signal };
  mouse.addEventListener('change', reset, options);
  motion.addEventListener('change', reset, options);
  doc.addEventListener('pointerover', track, options);
  doc.addEventListener('pointermove', track, options);
  doc.addEventListener('pointerout', leave, options);
  doc.addEventListener('pointerleave', leave, { ...options, capture: true });
  return () => {
    listeners.abort();
    reset();
  };
}
