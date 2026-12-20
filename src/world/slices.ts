/**
 * The hero slicing apart. A picture of the hero's last frame is cut into vertical
 * slices, each carrying its own part of the name and tagline (a clipped copy of the
 * real text), and the slices peel away into depth, the middle first, uncovering the
 * sakura world drawn live behind them. Played backwards, they fly home and the hero
 * is whole again.
 *
 * Plain CSS 3D on a fixed overlay: the picture is copied once per run, and the
 * animation is transforms and opacity only, so it costs the GPU next to nothing.
 */

export interface Slices {
  /** Copy the hero's current frame. Call right after the hero has drawn. */
  capture(): void;
  /** Peel the slices away over `ms`. */
  open(ms: number): void;
  /** Fly the slices home over `ms`. */
  close(ms: number): void;
  /** Jump any running animation to its end. */
  finish(): void;
  hide(): void;
}

export interface SlicesOptions {
  root: HTMLElement;
  canvas: HTMLCanvasElement;
  /** Phones: fewer slices and no shading. */
  phone: boolean;
}

export function createSlices({ root, canvas, phone }: SlicesOptions): Slices {
  const count = phone ? 5 : 9;

  // The overlay is a shallow copy of the hero itself, so the copied text keeps the
  // hero's styles (its fonts, glow and seam colours) without being part of the page.
  const overlay = root.cloneNode(false) as HTMLElement;
  for (const name of ['id', 'data-hero', 'aria-label', 'aria-labelledby', 'role', 'data-ready']) overlay.removeAttribute(name);
  overlay.classList.add('slices');
  overlay.setAttribute('aria-hidden', 'true');
  overlay.hidden = true;
  document.body.append(overlay);

  let built = { width: 0, height: 0 };
  let strips: { el: HTMLDivElement; shot: HTMLCanvasElement; shade: HTMLDivElement | null; x: number; w: number }[] = [];
  let running: Animation[] = [];

  /** Lays the slices out for the current viewport, with copies of the hero's text. */
  function build() {
    const width = innerWidth;
    const height = innerHeight;
    built = { width, height };
    overlay.replaceChildren();
    strips = [];
    const box = root.getBoundingClientRect();
    const texts = [...root.querySelectorAll<HTMLElement>('.hero__copy, .hero__decoration')].map((el) => {
      const r = el.getBoundingClientRect();
      return { el, left: r.left - box.left, top: r.top - box.top, width: r.width, height: r.height };
    });
    for (let i = 0; i < count; i++) {
      const x = Math.round((i * width) / count);
      // One pixel of overlap, so no hairline shows between slices.
      const w = Math.round(((i + 1) * width) / count) - x + (i < count - 1 ? 1 : 0);
      const el = document.createElement('div');
      el.className = 'slice';
      el.style.left = `${x}px`;
      el.style.width = `${w}px`;
      const shot = document.createElement('canvas');
      shot.className = 'slice__shot';
      el.append(shot);
      for (const t of texts) {
        const copy = t.el.cloneNode(true) as HTMLElement;
        copy.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
        Object.assign(copy.style, {
          position: 'absolute', margin: '0', left: `${t.left - x}px`, top: `${t.top}px`, width: `${t.width}px`, height: `${t.height}px`,
        });
        el.append(copy);
      }
      let shade: HTMLDivElement | null = null;
      if (!phone) {
        shade = document.createElement('div');
        shade.className = 'slice__shade';
        el.append(shade);
      }
      overlay.append(el);
      strips.push({ el, shot, shade, x, w });
    }
  }

  function keyframes(i: number): { slice: Keyframe[]; shade: Keyframe[]; delay: number } {
    const u = (i + 0.5) / count - 0.5;
    const side = i % 2 ? -1 : 1;
    const depth = phone ? 500 : 900;
    return {
      slice: [
        { transform: 'none', opacity: 1, offset: 0 },
        { transform: `translate3d(${u * 6}vw, ${side * 0.6}vh, -${depth * 0.14}px) rotateY(${-u * 26}deg)`, opacity: 1, offset: 0.32 },
        { transform: `translate3d(${u * 70}vw, ${side * 7}vh, -${depth}px) rotateY(${-u * 78}deg) rotateZ(${u * 7}deg)`, opacity: 0, offset: 1 },
      ],
      shade: [{ opacity: 0 }, { opacity: 0.6, offset: 0.45 }, { opacity: 0.2 }],
      // The middle peels first, so the great tree is revealed at the centre.
      delay: Math.abs(u) * 2,
    };
  }

  function play(ms: number, direction: PlaybackDirection) {
    finish();
    overlay.hidden = false;
    const spread = 0.18 * ms;
    running = strips.flatMap((s, i) => {
      const k = keyframes(i);
      const timing: KeyframeAnimationOptions = {
        duration: ms - spread,
        delay: direction === 'normal' ? k.delay * spread * 0.5 : (1 - k.delay) * spread * 0.5,
        easing: 'cubic-bezier(0.55, 0, 0.3, 1)',
        fill: 'both',
        direction,
      };
      const anims = [s.el.animate(k.slice, timing)];
      if (s.shade) anims.push(s.shade.animate(k.shade, timing));
      return anims;
    });
  }

  function finish() {
    for (const a of running) {
      try { a.finish(); } catch { /* already done */ }
    }
    running = [];
  }

  return {
    capture() {
      if (built.width !== innerWidth || built.height !== innerHeight || !strips.length) build();
      // Keep the overlay's day/night state in step with the hero's.
      overlay.dataset.mode = root.dataset.mode ?? '';
      overlay.style.cssText = root.style.cssText;
      const scale = canvas.width / Math.max(1, innerWidth);
      for (const s of strips) {
        const sx = Math.round(s.x * scale);
        const sw = Math.max(1, Math.round(s.w * scale));
        if (s.shot.width !== sw || s.shot.height !== canvas.height) {
          s.shot.width = sw;
          s.shot.height = canvas.height;
        }
        s.shot.getContext('2d')?.drawImage(canvas, sx, 0, sw, canvas.height, 0, 0, sw, canvas.height);
      }
    },
    open(ms) {
      play(ms, 'normal');
    },
    close(ms) {
      play(ms, 'reverse');
    },
    finish,
    hide() {
      overlay.hidden = true;
    },
  };
}
