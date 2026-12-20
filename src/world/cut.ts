/**
 * The samurai cut: how the hero opens onto the sakura grove.
 *
 * One clean diagonal stroke through the name, corner to corner. Then:
 *   slash   a bright blade flash races along the cut line (lightning fast);
 *   still   a beat where everything holds;
 *   impact  a small shake, a ring of light, a light flash, and petals blasted
 *           along the line in the blade's wake;
 *   reveal  the two halves slide apart along the cut and drift back into depth,
 *           uncovering the grove drawn live behind them (about 1.5 s in all).
 * Played the other way, the halves slide home and the hero is whole again.
 *
 * The halves are a picture of the hero's last frame (copied once) plus copies of its
 * text, clipped on either side of the line. CSS and the Web Animations API only:
 * transforms and opacity, so it costs the GPU next to nothing.
 */

export interface CutTiming {
  /** When the halves start to part, in ms after open(): the page waits until then. */
  hold: number;
  /** How long the halves take to part, in ms. */
  reveal: number;
}

export interface Cut {
  /** Copy the hero's current frame. Call right after the hero has drawn. */
  capture(): void;
  /** Play the cut. */
  open(): CutTiming;
  /**
   * Play the cut once, all but invisible, while the hero is idle. The first time a
   * browser draws the blade's glow, the ring and the petals it compiles shaders for
   * them (about 0.2 s, once per session): this does that before anyone is watching.
   */
  rehearse(): void;
  /** Reduced motion: the whole picture simply fades away over `ms`. */
  fade(ms: number): void;
  /** Slide the halves home over `ms`. */
  close(ms: number): void;
  /** Jump any running animation to its end. */
  finish(): void;
  hide(): void;
}

export interface CutOptions {
  root: HTMLElement;
  canvas: HTMLCanvasElement;
  /** Phones: fewer petals, a gentler impact. */
  phone: boolean;
}

/** About 1.5 s in all: the slash, a short held breath, the impact, then the reveal. */
const SLASH = 110;
const STILL = 190;
const REVEAL = 1150;

interface Line {
  /** A point on the line (the middle of the name), in px. */
  cx: number;
  cy: number;
  /** Unit direction, bottom-left to top-right. */
  dx: number;
  dy: number;
  /** Where the line enters and leaves the screen. */
  ax: number;
  ay: number;
  bx: number;
  by: number;
}

/** The cut runs through the middle of the name, rising left to right at about the screen's diagonal. */
export function cutLine(width: number, height: number, name: { x: number; y: number }): Line {
  let dx = width;
  let dy = -height * 0.92;
  const len = Math.hypot(dx, dy);
  dx /= len;
  dy /= len;
  // Walk out from the name to the left and right edges of the screen (and a little beyond).
  const toLeft = (name.x + 40) / dx;
  const toRight = (width - name.x + 40) / dx;
  return {
    cx: name.x, cy: name.y, dx, dy,
    ax: name.x - dx * toLeft, ay: name.y - dy * toLeft,
    bx: name.x + dx * toRight, by: name.y + dy * toRight,
  };
}

export function createCut({ root, canvas, phone }: CutOptions): Cut {
  // The overlay is a shallow copy of the hero, so the copied text keeps the hero's styles.
  const overlay = root.cloneNode(false) as HTMLElement;
  for (const name of ['id', 'data-hero', 'aria-label', 'aria-labelledby', 'role', 'data-ready', 'data-sliced']) overlay.removeAttribute(name);
  overlay.classList.add('cut');
  overlay.setAttribute('aria-hidden', 'true');
  overlay.hidden = true;
  document.body.append(overlay);

  const stage = document.createElement('div');
  stage.className = 'cut__stage';
  overlay.append(stage);
  const fx = document.createElement('div');
  fx.className = 'cut__fx';
  overlay.append(fx);

  let size = { width: 0, height: 0 };
  let halves: { el: HTMLDivElement; shot: HTMLCanvasElement; side: 1 | -1 }[] = [];
  let line: Line = cutLine(1, 1, { x: 0, y: 0 });
  let running: Animation[] = [];

  function build() {
    const width = innerWidth;
    const height = innerHeight;
    size = { width, height };
    stage.replaceChildren();
    const box = root.getBoundingClientRect();
    const nameEl = root.querySelector<HTMLElement>('[data-hero-name]');
    const n = nameEl?.getBoundingClientRect();
    line = cutLine(width, height, n ? { x: n.left + n.width * 0.55, y: n.top + n.height * 0.55 } : { x: width / 2, y: height / 2 });
    const texts = [...root.querySelectorAll<HTMLElement>('.hero__copy, .hero__decoration')].map((el) => {
      const r = el.getBoundingClientRect();
      return { el, left: r.left - box.left, top: r.top - box.top, width: r.width, height: r.height };
    });
    // Each half is the whole picture, clipped to one side of the line.
    const far = Math.hypot(width, height) * 3;
    const { dx, dy, cx, cy } = line;
    const nx = dy;
    const ny = -dx; // the normal pointing up and to the left
    const p1 = [cx - dx * far, cy - dy * far];
    const p2 = [cx + dx * far, cy + dy * far];
    halves = ([1, -1] as const).map((side) => {
      const el = document.createElement('div');
      el.className = 'cut__half';
      const q2 = [p2[0] + nx * far * side, p2[1] + ny * far * side];
      const q1 = [p1[0] + nx * far * side, p1[1] + ny * far * side];
      el.style.clipPath = `polygon(${[p1, p2, q2, q1].map(([x, y]) => `${x.toFixed(1)}px ${y.toFixed(1)}px`).join(', ')})`;
      const shot = document.createElement('canvas');
      shot.className = 'cut__shot';
      el.append(shot);
      for (const t of texts) {
        const copy = t.el.cloneNode(true) as HTMLElement;
        copy.querySelectorAll('[id]').forEach((node) => node.removeAttribute('id'));
        Object.assign(copy.style, {
          position: 'absolute', margin: '0', left: `${t.left}px`, top: `${t.top}px`, width: `${t.width}px`, height: `${t.height}px`,
        });
        el.append(copy);
      }
      // A thin bright edge along the cut face.
      el.append(along('cut__edge'));
      stage.append(el);
      return { el, shot, side };
    });
  }

  /** A line element laid along the cut, from its start (transform-origin left). */
  function along(className: string): HTMLDivElement {
    const el = document.createElement('div');
    el.className = className;
    const length = Math.hypot(line.bx - line.ax, line.by - line.ay);
    const angle = Math.atan2(line.by - line.ay, line.bx - line.ax);
    // `rotate`, not `transform`: the blade grows with `scale`, which must apply before the turn.
    Object.assign(el.style, { left: `${line.ax}px`, top: `${line.ay}px`, width: `${length}px`, rotate: `${angle}rad` });
    return el;
  }

  function finish() {
    for (const a of running) {
      try { a.finish(); } catch { /* already done */ }
    }
    running = [];
    fx.replaceChildren();
  }

  let rehearsal = 0;

  function track(...anims: Animation[]) {
    running.push(...anims);
  }

  /**
   * The halves parting: mostly straight away from the cut, sliding a little along it,
   * and back into depth. Moving away from the cut carries each half's outer edges off
   * screen first, so only the cut face is ever seen; the sideways travel is large enough
   * to cover the shrink of going back into depth. (No twist: it swings a corner inwards.)
   */
  function partFrames(side: 1 | -1): Keyframe[] {
    const diag = Math.hypot(size.width, size.height);
    const away = diag * (phone ? 0.36 : 0.32) * side;
    const along = away * 0.35;
    const { dx, dy } = line;
    const nx = dy;
    const ny = -dx;
    const x = nx * away + dx * along;
    const y = ny * away + dy * along;
    const z = phone ? -200 : -360;
    return [
      { transform: 'none', opacity: 1, offset: 0 },
      { transform: `translate3d(${x * 0.06}px, ${y * 0.06}px, ${z * 0.05}px)`, opacity: 1, offset: 0.16 },
      { transform: `translate3d(${x * 0.6}px, ${y * 0.6}px, ${z * 0.6}px)`, opacity: 1, offset: 0.62 },
      { transform: `translate3d(${x}px, ${y}px, ${z}px)`, opacity: 0, offset: 1 },
    ];
  }

  function blastPetals() {
    const count = phone ? 14 : 46;
    const { dx, dy, ax, ay, bx, by } = line;
    for (let i = 0; i < count; i++) {
      const k = Math.random();
      const x = ax + (bx - ax) * k;
      const y = ay + (by - ay) * k;
      if (x < -20 || y < -20 || x > size.width + 20 || y > size.height + 20) continue;
      const petal = document.createElement('span');
      petal.className = 'cut__petal';
      fx.append(petal);
      // Carried along the stroke (it ran bottom-left to top-right), scattered off either side.
      const speed = (0.25 + Math.random() * 0.75) * (phone ? 220 : 420);
      const scatter = (Math.random() * 2 - 1) * (phone ? 90 : 180);
      const ex = x + dx * speed + dy * scatter;
      const ey = y + dy * speed - dx * scatter + 60 + Math.random() * 80;
      const spin = Math.random() * 720 - 360;
      const scale = 0.7 + Math.random() * 0.9;
      const duration = 850 + Math.random() * 550;
      track(petal.animate([
        { transform: `translate3d(${x}px, ${y}px, 0) rotate(0deg) scale(${scale})`, opacity: 0 },
        { opacity: 1, offset: 0.06 },
        { transform: `translate3d(${(x + ex) / 2}px, ${(y + ey) / 2 - 20}px, 0) rotate(${spin / 2}deg) scale(${scale})`, opacity: 0.95, offset: 0.4 },
        { transform: `translate3d(${ex}px, ${ey}px, 0) rotate(${spin}deg) scale(${scale * 0.8})`, opacity: 0 },
      ], { duration, easing: 'cubic-bezier(0.1, 0.7, 0.3, 1)', fill: 'forwards' }));
    }
  }

  return {
    capture() {
      if (size.width !== innerWidth || size.height !== innerHeight || !halves.length) build();
      overlay.dataset.mode = root.dataset.mode ?? '';
      overlay.style.cssText = root.style.cssText;
      if (rehearsal) overlay.style.opacity = '0.01';
      for (const h of halves) {
        if (h.shot.width !== canvas.width || h.shot.height !== canvas.height) {
          h.shot.width = canvas.width;
          h.shot.height = canvas.height;
        }
        h.shot.getContext('2d')?.drawImage(canvas, 0, 0);
      }
    },

    rehearse() {
      if (!overlay.hidden) return;
      this.open();
      overlay.style.opacity = '0.01';
      rehearsal = window.setTimeout(() => {
        rehearsal = 0;
        finish();
        overlay.hidden = true;
        overlay.style.opacity = '';
      }, SLASH + STILL + 200);
    },

    open() {
      if (rehearsal) {
        clearTimeout(rehearsal);
        rehearsal = 0;
      }
      finish();
      overlay.style.opacity = '';
      overlay.hidden = false;
      const impact = SLASH + STILL;

      // The slash: the blade flash races along the line, holds through the stillness, fades.
      const blade = along('cut__blade');
      fx.append(blade);
      track(blade.animate([
        { scale: '0 1', opacity: 1, offset: 0 },
        { scale: '1 1', opacity: 1, offset: SLASH / (impact + 300) },
        { scale: '1 1', opacity: 0.85, offset: impact / (impact + 300) },
        { scale: '1 1.6', opacity: 0, offset: 1 },
      ], { duration: impact + 300, easing: 'linear', fill: 'forwards' }));
      for (const h of halves) {
        track(h.el.querySelector<HTMLElement>('.cut__edge')!.animate(
          [{ opacity: 0 }, { opacity: 0, offset: SLASH / impact }, { opacity: 1, offset: 1 }],
          { duration: impact, fill: 'forwards' },
        ));
      }

      // The impact: shake, a ring of light from the name, a flash, and petals.
      const shake = phone ? 4 : 9;
      track(stage.animate([
        { transform: 'none' },
        { transform: `translate(${shake}px, ${-shake * 0.6}px)` },
        { transform: `translate(${-shake * 0.8}px, ${shake * 0.5}px)` },
        { transform: `translate(${shake * 0.5}px, ${shake * 0.3}px)` },
        { transform: `translate(${-shake * 0.2}px, ${-shake * 0.2}px)` },
        { transform: 'none' },
      ], { duration: 240, delay: impact, easing: 'ease-out' }));
      const ring = document.createElement('div');
      ring.className = 'cut__ring';
      Object.assign(ring.style, { left: `${line.cx}px`, top: `${line.cy}px` });
      fx.append(ring);
      track(ring.animate([
        { transform: 'translate(-50%, -50%) scale(0.1)', opacity: 0 },
        { transform: 'translate(-50%, -50%) scale(0.5)', opacity: 1, offset: 0.12 },
        { transform: 'translate(-50%, -50%) scale(3.2)', opacity: 0 },
      ], { duration: phone ? 600 : 900, delay: impact, easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)', fill: 'both' }));
      if (!phone) {
        const flash = document.createElement('div');
        flash.className = 'cut__flash';
        fx.append(flash);
        track(flash.animate([{ opacity: 0 }, { opacity: 0.42, offset: 0.15 }, { opacity: 0 }], { duration: 320, delay: impact, fill: 'both' }));
      }
      setTimeout(() => { if (!overlay.hidden) blastPetals(); }, impact);

      // The reveal.
      const reveal = impact + 40;
      for (const h of halves) {
        track(h.el.animate(partFrames(h.side), { duration: REVEAL, delay: reveal, easing: 'cubic-bezier(0.32, 0, 0.18, 1)', fill: 'both' }));
      }
      return { hold: reveal, reveal: REVEAL };
    },

    fade(ms) {
      finish();
      overlay.hidden = false;
      for (const h of halves) h.el.querySelector<HTMLElement>('.cut__edge')!.style.opacity = '0';
      const a = stage.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms, easing: 'ease-out', fill: 'forwards' });
      a.onfinish = () => { overlay.hidden = true; a.cancel(); };
      track(a);
    },

    close(ms) {
      finish();
      overlay.hidden = false;
      for (const h of halves) {
        h.el.querySelector<HTMLElement>('.cut__edge')!.style.opacity = '0';
        track(h.el.animate(partFrames(h.side), { duration: ms, easing: 'cubic-bezier(0.45, 0, 0.2, 1)', fill: 'both', direction: 'reverse' }));
      }
    },

    finish,

    hide() {
      overlay.hidden = true;
    },
  };
}
