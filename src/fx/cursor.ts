import './cursor.css';

const native = `
  a, button, input, textarea, select, label, summary, [role="button"], [role="link"],
  [tabindex], [contenteditable], [draggable="true"], audio, video, p, h1, h2, h3,
  h4, h5, h6, li, dt, dd, blockquote, figcaption, code, pre, .tag, [data-fx]`;

function needsCursor(el: Element): boolean {
  if (el.closest(native)) return true;
  // Catch bare text in spans, divs and other unmarked elements.
  for (const node of el.childNodes) {
    if (node.nodeType === Node.TEXT_NODE && node.textContent?.trim()) return true;
  }
  const style = el.ownerDocument.defaultView!.getComputedStyle(el);
  return style.userSelect === 'text' || style.userSelect === 'all' ||
    ['text', 'pointer', 'grab', 'grabbing'].includes(style.cursor);
}

function createTrail(layer: HTMLElement) {
  const pool: { petal: Element; animation: Animation }[] = [];
  let slot = 0;
  let last = -Infinity;

  return {
    drop(x: number, y: number, now: number) {
      if (!layer.animate || now - last < 100) return;
      last = now;
      const petal = pool[slot]?.petal ?? layer.appendChild(layer.ownerDocument.createElement('span'));
      pool[slot]?.animation.cancel();
      const wind = Math.random() * 36 - 18;
      const angle = Math.random() * 180;
      const pose = (dx: number, dy: number, turn: number) =>
        `translate3d(${x + dx}px, ${y + dy}px, 0) rotate(${angle + turn}deg)`;
      const animation = petal.animate([
        { transform: pose(0, 0, 0), opacity: 0.85 },
        { transform: pose(wind / 2 + 6, 12, 65), opacity: 0.6 },
        { transform: pose(wind, 38, 150), opacity: 0 },
      ], 800);
      pool[slot] = { petal, animation };
      slot = (slot + 1) % 8;
    },
    clear() {
      for (const { animation } of pool) animation.cancel();
      last = -Infinity;
    },
  };
}

export function mountCursor(doc: Document = document): () => void {
  if (!doc.defaultView?.matchMedia) return () => {};
  const win = doc.defaultView;
  const mouse = win.matchMedia('(hover: hover) and (pointer: fine)');
  const motion = win.matchMedia('(prefers-reduced-motion: reduce)');
  const layer = doc.createElement('div');
  layer.className = 'lantern';
  layer.setAttribute('aria-hidden', 'true');
  const light = layer.appendChild(doc.createElement('div'));
  const trail = createTrail(layer);
  let target: Element | undefined;
  let halo = false;
  let x = 0, y = 0, toX = 0, toY = 0;
  let previous = 0;
  let frame = 0;

  function draw() {
    light.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  }

  function settle() {
    win.cancelAnimationFrame(frame);
    frame = 0;
    trail.clear();
    x = toX;
    y = toY;
    draw();
  }

  function follow() {
    frame = 0;
    if (Math.abs(toX - x) + Math.abs(toY - y) < 0.25) {
      x = toX;
      y = toY;
    } else {
      x += (toX - x) * 0.45;
      y += (toY - y) * 0.45;
      frame = win.requestAnimationFrame(follow);
    }
    draw();
  }

  function hide() {
    if (!target) return;
    target.removeAttribute('data-lantern');
    target = undefined;
    layer.remove();
    settle();
  }

  function track(event: PointerEvent) {
    if (!mouse.matches || event.pointerType !== 'mouse' || doc.hidden) return hide();
    const el = event.target;
    if (!(el instanceof win.Element)) return;
    const first = !target;
    if (target !== el) {
      const dim = needsCursor(el);
      target?.removeAttribute('data-lantern');
      target = el;
      target.toggleAttribute('data-lantern', !dim);
      if (dim && !halo) trail.clear();
      halo = dim;
      layer.classList.toggle('lantern--dim', halo);
      if (first) doc.body.append(layer);
    }

    const now = event.timeStamp;
    const dx = event.clientX - toX, dy = event.clientY - toY;
    if (!first && !halo && !motion.matches && event.type === 'pointermove' &&
        Math.hypot(dx, dy) > Math.max(3, (now - previous) * 0.45)) {
      trail.drop(toX, toY, now);
    }
    previous = now;
    toX = event.clientX;
    toY = event.clientY;
    if (first || motion.matches) {
      x = toX;
      y = toY;
      draw();
    } else if (!frame) {
      frame = win.requestAnimationFrame(follow);
    }
  }

  const listeners = new win.AbortController();
  const options = { passive: true, signal: listeners.signal };
  mouse.addEventListener('change', hide, options);
  motion.addEventListener('change', settle, options);
  doc.addEventListener('pointerover', track, options);
  doc.addEventListener('pointermove', track, options);
  doc.addEventListener('pointerout', (event) => {
    if (!event.relatedTarget) hide();
  }, options);
  doc.addEventListener('pointerleave', hide, options);
  doc.addEventListener('pointercancel', hide, options);
  doc.addEventListener('visibilitychange', hide, options);
  win.addEventListener('blur', hide, options);
  return () => {
    listeners.abort();
    hide();
  };
}
