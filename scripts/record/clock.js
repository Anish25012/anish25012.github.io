// Runs in the page before anything else (see record.mjs). Until take() the page runs on
// the real clock; after it, time only moves when step() is called: performance.now(),
// requestAnimationFrame, setTimeout and every animation and transition on the page follow
// the stepped clock, so each frame can take as long as it likes to draw and to be
// photographed, and the recording still plays at full speed.
(() => {
  // A real pointer, wheel or key over the window (someone using the laptop) never reaches
  // the page, and a covered window is not a hidden one. (The recorder's own clicks are not
  // "trusted" ones, so they pass.)
  for (const type of ['pointermove', 'pointerdown', 'pointerup', 'pointerenter', 'pointerover', 'pointerleave', 'mousemove', 'mousedown', 'mouseup', 'mouseover', 'click', 'wheel', 'touchstart', 'touchend', 'keydown', 'keyup']) {
    window.addEventListener(type, (e) => { if (e.isTrusted) { e.stopImmediatePropagation(); if (e.cancelable) e.preventDefault(); } }, { capture: true, passive: false });
  }
  Object.defineProperty(document, 'hidden', { get: () => false });
  window.addEventListener('visibilitychange', (e) => e.stopImmediatePropagation(), true);

  // The same petals and lanterns in every recording.
  let seed = 20261222;
  Math.random = () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const real = { now: performance.now.bind(performance), raf: window.requestAnimationFrame.bind(window), caf: window.cancelAnimationFrame.bind(window), set: window.setTimeout.bind(window), clear: window.clearTimeout.bind(window) };
  let taken = false; let now = 0; let id = 1e9;
  let frames = new Map(); const timers = new Map();
  performance.now = () => (taken ? now : real.now());
  window.requestAnimationFrame = (fn) => { if (!taken) return real.raf(fn); frames.set(++id, fn); return id; };
  window.cancelAnimationFrame = (n) => { if (!frames.delete(n)) real.caf(n); };
  window.setTimeout = (fn, ms = 0, ...args) => { if (!taken || typeof fn !== 'function') return real.set(fn, ms, ...args); timers.set(++id, { at: now + ms, fn: () => fn(...args) }); return id; };
  window.clearTimeout = (n) => { if (!timers.delete(n)) real.clear(n); };

  // Animations (the cut's, and the page's CSS transitions): each is paused where it stands
  // and moved along by hand. `held` maps an animation to the stepped time it began at.
  const held = new Map();
  const over = new WeakSet();
  const hold = (a, began) => {
    if (held.has(a) || over.has(a)) return;
    try { a.pause(); } catch { return; }
    held.set(a, began);
  };
  const animate = Element.prototype.animate;
  Element.prototype.animate = function (...args) {
    const a = animate.apply(this, args);
    if (taken) { hold(a, now); a.currentTime = 0; }
    return a;
  };
  const advance = () => {
    // (New transitions start with the styles this step changed.)
    void document.body.offsetWidth;
    for (const a of document.getAnimations()) hold(a, now - (Number(a.currentTime) || 0));
    for (const [a, began] of held) {
      if (a.playState === 'idle' || a.playState === 'finished') { over.add(a); held.delete(a); continue; }
      const end = a.effect?.getComputedTiming().endTime;
      if (typeof end === 'number' && Number.isFinite(end) && now - began >= end) {
        over.add(a);
        try { a.finish(); } catch { /* an endless one */ }
        held.delete(a);
      } else {
        a.currentTime = now - began;
      }
    }
  };

  window.__clock = {
    take() { now = real.now(); taken = true; advance(); },
    /** One frame: `ms` later, due timers first, then the frame callbacks, then the animations. */
    step(ms) {
      now += ms;
      for (const [key, t] of [...timers].sort((a, b) => a[1].at - b[1].at)) if (t.at <= now && timers.delete(key)) t.fn();
      const run = frames; frames = new Map();
      for (const fn of run.values()) fn(now);
      advance();
      return now;
    },
  };
})();
