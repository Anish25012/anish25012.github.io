import { emit, on } from '../site/events';
import { visibleTheme } from '../site/theme';
import { createHold, createSakuraMatcher, holdMs } from './gestures';
import './seal.css';

function theme(doc: Document) {
  const mode = doc.documentElement.dataset.theme;
  return visibleTheme(mode === 'night' || mode === 'day' ? mode : 'split');
}

function mountSun(doc: Document) {
  const sun = doc.querySelector<HTMLButtonElement>('[data-sun]');
  if (!sun) return;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let pending: number | undefined;
  const sync = () => {
    window.clearTimeout(pending);
    pending = undefined;
    const night = theme(doc) === 'night';
    sun.toggleAttribute('data-set', night);
    sun.setAttribute('aria-label', night ? 'Raise the sun' : 'Set the sun');
    sun.removeAttribute('data-moving');
  };
  sun.addEventListener('click', () => {
    if (pending !== undefined) return;
    const mode = theme(doc) === 'day' ? 'night' : 'day';
    const finish = () => {
      emit('aj:set-mode', { mode });
      sync();
    };
    if (motion.matches) return finish();
    sun.setAttribute('data-moving', '');
    sun.toggleAttribute('data-set', mode === 'night');
    pending = window.setTimeout(finish, 1200);
  });
  on('aj:mode', sync);
  new MutationObserver(sync).observe(doc.documentElement, { attributeFilter: ['data-theme'] });
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (!doc.documentElement.hasAttribute('data-theme')) sync();
  });
  sync();
}

const fields = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';
const occupied = `a, button, label, p, h1, h2, h3, h4, li, .tag, [data-fx], [data-demo], ${fields}`;

function openWater(target: EventTarget | null) {
  return target instanceof Element && target.closest('[data-world]') && !target.closest(occupied);
}

export function mountEggs(doc: Document = document): void {
  mountSun(doc);
  const match = createSakuraMatcher();
  let nextBlossom = 0;
  let nextGather = 0;
  function blossom() {
    const now = performance.now();
    if (now < nextBlossom) return;
    nextBlossom = now + 6000;
    emit('aj:hanami');
  }
  function gather(x: number, y: number) {
    const now = performance.now();
    if (now < nextGather || theme(doc) !== 'night' || !openWater(doc.elementFromPoint(x, y))) return;
    nextGather = now + 10000;
    emit('aj:firefly-gather', { x, y });
  }

  doc.addEventListener('keydown', (e) => {
    if (e.repeat || e.isComposing || e.altKey || e.ctrlKey || e.metaKey ||
        doc.activeElement?.closest(fields) || (e.target instanceof Element && e.target.closest(fields))) {
      match('');
    } else if (match(e.key)) blossom();
  });

  const seal = doc.querySelector('[data-hero-seal]');
  seal?.addEventListener('contextmenu', (e) => e.preventDefault());
  let press: { id: number; hold: ReturnType<typeof createHold> } | undefined;
  let rest: PointerEvent | undefined;
  let latest: PointerEvent | undefined;
  let timer: number | undefined;
  function cancel() {
    window.clearTimeout(timer);
    press = undefined;
    rest = latest = undefined;
  }

  // Observe gestures passively so the browser still owns scrolling and selection.
  doc.addEventListener('pointerdown', (e) => {
    cancel();
    if (e.pointerType === 'mouse' || !e.isPrimary || e.button !== 0) return;
    const onSeal = e.target instanceof Element && seal?.contains(e.target);
    if (!onSeal && (!openWater(e.target) || theme(doc) !== 'night')) return;
    const { clientX: x, clientY: y } = e;
    const hold = createHold(x, y, performance.now());
    press = { id: e.pointerId, hold };
    timer = window.setTimeout(() => {
      if (hold.ready(performance.now())) {
        if (onSeal) blossom();
        else gather(x, y);
      }
      cancel();
    }, holdMs + 1);
  }, { passive: true });

  doc.addEventListener('pointermove', (e) => {
    const { clientX: x, clientY: y } = e;
    if (press) {
      if (e.pointerId === press.id && !press.hold.move(x, y)) cancel();
      return;
    }
    if (e.pointerType !== 'mouse') return;
    if (e.buttons || !openWater(e.target) || theme(doc) !== 'night') return cancel();
    if (rest && Math.hypot(x - rest.clientX, y - rest.clientY) < 4) {
      latest = e;
      return;
    }
    cancel();
    rest = latest = e;
    timer = window.setTimeout(() => {
      if (latest) gather(latest.clientX, latest.clientY);
    }, 1200);
  }, { passive: true });
  doc.addEventListener('pointerup', cancel);
  doc.addEventListener('pointercancel', cancel);
  doc.addEventListener('pointerleave', cancel);
  doc.addEventListener('visibilitychange', cancel);
  window.addEventListener('blur', cancel);
  window.addEventListener('scroll', cancel, { capture: true, passive: true });
}
