/**
 * Sakura petals swirl in and gather into a chapter title's letters, then the real
 * HTML title (ChapterTitle.astro, driven by setChapter) settles in as they fade.
 */
import { setChapter } from './chapter';

export interface PetalTitleOptions {
  /** Night look (warmer, glowing petals). Read at each play. */
  night?: () => boolean;
  /** Fewer petals (phones). */
  light?: boolean;
  reducedMotion?: () => boolean;
}

export interface PetalTitle {
  /** Plays the gather; resolves when the HTML title is fully in (in = 1). */
  play(): Promise<void>;
  /** Fades the title away over `ms` (out 0 → 1); resolves when done. */
  leave(ms?: number): Promise<void>;
  /** Back to hidden (in 0, out 0), with no petals. */
  reset(): void;
  destroy(): void;
}

interface Point {
  x: number;
  y: number;
}

/** Pick evenly spaced points from a single-channel glyph mask. */
export function sampleTargets(
  alpha: Uint8ClampedArray, width: number, height: number, wanted: number,
): Point[] {
  let ink = 0;
  for (let i = 0; i < alpha.length; i++) if (alpha[i] >= 128) ink++;
  if (!ink || wanted <= 0 || width <= 0 || height <= 0) return [];

  // Keep one opaque pixel per occupied cell. A grid of isolated probes can
  // miss even an entire character, particularly the single stroke of 一.
  const step = Math.max(1, Math.floor(Math.sqrt(ink / wanted)));
  const candidates: Point[] = [];
  for (let top = 0; top < height; top += step) {
    for (let left = 0; left < width; left += step) {
      let best = Infinity;
      let pixel = -1;
      for (let y = top; y < Math.min(top + step, height); y++) {
        for (let x = left; x < Math.min(left + step, width); x++) {
          if (alpha[y * width + x] < 128) continue;
          const d = (x - left + 0.5 - step / 2) ** 2 + (y - top + 0.5 - step / 2) ** 2;
          if (d < best) {
            best = d;
            pixel = y * width + x;
          }
        }
      }
      if (pixel >= 0) candidates.push({ x: pixel % width, y: Math.floor(pixel / width) });
    }
  }
  if (candidates.length <= wanted) return candidates;

  // Fill the widest gap first, so the petals trace even fine serifs.
  const nearest = new Float64Array(candidates.length).fill(Infinity);
  const points: Point[] = [];
  let next = candidates[0];
  while (points.length < wanted) {
    const point = next;
    points.push(point);
    let widest = 0;
    for (let i = 0; i < candidates.length; i++) {
      const { x, y } = candidates[i];
      nearest[i] = Math.min(nearest[i], (x - point.x) ** 2 + (y - point.y) ** 2);
      if (nearest[i] > widest) {
        widest = nearest[i];
        next = candidates[i];
      }
    }
  }
  return points;
}

interface Flight {
  start: Point;
  target: Point;
  delay: number;
  arrival: number;
  bend: number;
}

const clamp = (v: number) => Math.max(0, Math.min(1, v));

/** Milliseconds from play. The sideways curl is perpendicular to the journey,
 * so forward progress never reverses. The renderer reuses a scratch point. */
export function petalAt(p: Flight, t: number, point: Point = { x: 0, y: 0 }): Point {
  if (t >= p.arrival) return p.target;
  if (t <= p.delay) return p.start;
  const u = (t - p.delay) / (p.arrival - p.delay);
  const k = u * (2 - u);
  const curl = p.bend * Math.sin(Math.PI * k) + 0.055 * Math.sin(3 * Math.PI * k);
  const dx = p.target.x - p.start.x;
  const dy = p.target.y - p.start.y;
  point.x = p.start.x + k * dx - curl * dy;
  point.y = p.start.y + k * dy + curl * dx;
  return point;
}

const arrive = 1100;
const reveal = arrive + 150;
const dissolve = 400;

function textTargets(el: HTMLElement, wanted: number): Point[] {
  const box = el.getBoundingClientRect();
  const text = el.textContent.trim();
  if (!box.width || !box.height || !text) return [];

  const mask = document.createElement('canvas');
  const width = mask.width = Math.ceil(box.width);
  const height = mask.height = Math.ceil(box.height);
  const ctx = mask.getContext('2d', { willReadFrequently: true });
  if (!ctx) return [];
  const css = getComputedStyle(el);
  ctx.font = css.font || `${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = css.letterSpacing;
  ctx.textAlign = 'center';
  const metrics = ctx.measureText(text);
  const baseline = (metrics.fontBoundingBoxAscent - metrics.fontBoundingBoxDescent) / 2 || 0;

  if (css.writingMode === 'vertical-rl') {
    const chars = Array.from(text);
    for (let i = 0; i < chars.length; i++) {
      ctx.fillText(chars[i], box.width / 2, (i + 0.5) * box.height / chars.length + baseline);
    }
  } else if (box.height > parseFloat(css.lineHeight) * 1.5 && el.firstChild instanceof Text) {
    // Honour the browser's balanced line breaks on longer project names.
    const range = document.createRange();
    for (const word of el.firstChild.data.matchAll(/\S+/g)) {
      range.setStart(el.firstChild, word.index);
      range.setEnd(el.firstChild, word.index + word[0].length);
      const rect = range.getBoundingClientRect();
      ctx.fillText(word[0], rect.left - box.left + rect.width / 2, rect.top - box.top + rect.height / 2 + baseline);
    }
  } else {
    const x = (box.width + (parseFloat(css.paddingLeft) || 0)) / 2;
    ctx.fillText(css.textTransform === 'uppercase' ? text.toUpperCase() : text, x, box.height / 2 + baseline);
  }

  const rgba = ctx.getImageData(0, 0, width, height).data;
  const alpha = new Uint8ClampedArray(width * height);
  for (let i = 0; i < alpha.length; i++) alpha[i] = rgba[4 * i + 3];
  const points = sampleTargets(alpha, width, height, wanted);
  for (const point of points) {
    point.x += box.left + 0.5;
    point.y += box.top + 0.5;
  }
  return points;
}

function targets(chapter: HTMLElement, light: boolean): Point[] {
  const points: Point[] = [];
  for (const part of ['numeral', 'label', 'name']) {
    const el = chapter.querySelector<HTMLElement>(`.chapter__${part}`);
    if (!el) continue;
    const count = part === 'name' ? (light ? 100 : 280) - points.length : light ? 12 : 26;
    points.push(...textTargets(el, count));
  }
  return points;
}

// Each sprite is one cleft petal from a five-petalled blossom. Paint the wash
// and halo once at double resolution, including space for the glow.
const spriteCache = new Map<string, HTMLCanvasElement[]>();

function sprites(night: boolean, light: boolean): HTMLCanvasElement[] {
  const key = `${night}-${light}`;
  const cached = spriteCache.get(key);
  if (cached) return cached;
  const made = paintSprites(night, light);
  if (made.length) spriteCache.set(key, made);
  return made;
}

function paintSprites(night: boolean, light: boolean): HTMLCanvasElement[] {
  const tips = night ? ['#ffcabd', '#ffd6cb', '#ffe6d9'] : ['#f6c8d2', '#fad5de', '#fbe3e8'];
  const result: HTMLCanvasElement[] = [];
  for (const size of light ? [6, 7] : [6, 8.5, 11]) {
    for (const tip of tips) {
      const sprite = document.createElement('canvas');
      sprite.width = sprite.height = 48;
      const ctx = sprite.getContext('2d');
      if (!ctx) return [];
      ctx.setTransform(size * 2, 0, 0, size * 2, 24, 24);
      if (night) {
        ctx.shadowColor = 'rgba(255, 160, 94, 0.48)';
        ctx.shadowBlur = 9;
      }
      const wash = ctx.createLinearGradient(0, -0.5, 0, 0.5);
      wash.addColorStop(0, tip);
      wash.addColorStop(0.55, tip);
      wash.addColorStop(1, night ? '#e98464' : '#cf7289');
      ctx.fillStyle = wash;
      ctx.beginPath();
      ctx.moveTo(0, 0.5);
      ctx.bezierCurveTo(-0.48, 0.1, -0.43, -0.46, -0.1, -0.5);
      ctx.lineTo(0, -0.33);
      ctx.lineTo(0.1, -0.5);
      ctx.bezierCurveTo(0.48, -0.4, 0.36, 0.24, 0, 0.5);
      ctx.fill();
      result.push(sprite);
    }
  }
  return result;
}

function launch(target: Point, width: number, height: number, palette: HTMLCanvasElement[]) {
  const angle = Math.random() * 2 * Math.PI;
  const x = Math.cos(angle);
  const y = Math.sin(angle);
  const radius = Math.min((width / 2 + 12) / Math.abs(x), (height / 2 + 12) / Math.abs(y));
  return {
    start: { x: width / 2 + radius * x, y: height / 2 + radius * y },
    target,
    delay: Math.random() * 240,
    arrival: arrive - Math.random() * 330,
    bend: 0.12 + Math.random() * 0.34,
    phase: angle,
    spin: (Math.random() - 0.5) * 0.017,
    flutter: 0.009 + Math.random() * 0.013,
    drift: Math.random() < 0.18 ? 15 + Math.random() * 48 : 0,
    sprite: palette[Math.floor(Math.random() * palette.length)],
  };
}

function gather(ctx: CanvasRenderingContext2D, points: Point[], night: boolean, light: boolean) {
  const palette = sprites(night, light);
  if (!palette.length) return null;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const { innerWidth: width, innerHeight: height } = window;
  // (Setting a canvas's size reallocates it, even to the same size: only when it changed.)
  const w = Math.round(width * dpr);
  const h = Math.round(height * dpr);
  if (ctx.canvas.width !== w) ctx.canvas.width = w;
  if (ctx.canvas.height !== h) ctx.canvas.height = h;
  ctx.globalCompositeOperation = night ? 'lighter' : 'source-over';
  const petals = points.map(point => launch(point, width, height, palette));
  const scratch = { x: 0, y: 0 };
  let settled = false;

  return (ms: number, fade: number) => {
    if (settled && !fade) return;
    settled = ms >= arrive;
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.globalAlpha = (night ? 0.88 : 1) * (1 - fade * fade);
    const scale = dpr * (1 - fade * fade);
    for (let i = 0; i < petals.length; i++) {
      const p = petals[i];
      if (ms < p.delay) continue;
      const pos = petalAt(p, ms, scratch);
      const time = Math.min(ms, p.arrival) - p.delay;
      const rotation = p.phase + time * p.spin;
      const flutter = 0.74 + 0.26 * Math.sin(time * p.flutter + p.phase);
      const drift = p.drift * fade * fade;
      const cos = Math.cos(rotation) * scale;
      const sin = Math.sin(rotation) * scale;
      ctx.setTransform(cos * flutter, sin * flutter, -sin, cos,
        (pos.x + drift) * dpr, (pos.y - drift * 0.6) * dpr);
      ctx.drawImage(p.sprite, -12, -12, 24, 24);
    }
    ctx.resetTransform();
  };
}

export function mountPetalTitle(chapter: HTMLElement, options: PetalTitleOptions = {}): PetalTitle {
  let overlay: CanvasRenderingContext2D | null = null;
  let frame = 0;
  let finish: (() => void) | undefined;
  let destroyed = false;
  const state = { in: 1, out: 0 };
  const pointerEvents = chapter.style.pointerEvents;
  const restore: (() => void)[] = [];

  // Keep tracking fixed during the staged opacity changes. The controller
  // can also request a motionless fade independently of the OS setting.
  function hold(el: HTMLElement, property: string, value: string) {
    const previous = el.style.getPropertyValue(property);
    el.style.setProperty(property, value);
    restore.push(() => el.style.setProperty(property, previous));
  }

  function fadeOnly() {
    hold(chapter, 'transform', 'none');
    const name = chapter.querySelector<HTMLElement>('.chapter__name');
    if (name) {
      hold(name, 'transform', 'none');
      hold(name, 'filter', 'none');
    }
  }

  function show(entrance: number, exit: number) {
    state.in = entrance;
    state.out = exit;
    setChapter(chapter, state);
    if (entrance === 1 && exit === 0) chapter.style.pointerEvents = 'auto';
    else if (entrance === 0 || exit === 1) chapter.style.pointerEvents = pointerEvents;
  }

  function stop() {
    if (finish) cancelAnimationFrame(frame);
    if (overlay) overlay.clearRect(0, 0, overlay.canvas.width, overlay.canvas.height);
    for (const release of restore) release();
    restore.length = 0;
    finish?.();
    finish = undefined;
  }

  function animate(duration: number, update: (elapsed: number) => void): Promise<void> {
    return new Promise(resolve => {
      finish = resolve;
      const start = performance.now();
      function tick(now: number) {
        const elapsed = Math.max(0, now - start);
        update(Math.min(duration, elapsed));
        if (elapsed < duration) frame = requestAnimationFrame(tick);
        else stop();
      }
      frame = requestAnimationFrame(tick);
    });
  }

  function prepare() {
    const light = options.light ?? window.innerWidth <= 700;
    const points = targets(chapter, light);
    if (!points.length) return null;
    if (!overlay) {
      const canvas = document.createElement('canvas');
      overlay = canvas.getContext('2d');
      if (!overlay) return null;
      canvas.setAttribute('aria-hidden', 'true');
      canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:17';
      document.body.append(canvas);
    }
    return gather(overlay, points, options.night?.() ?? false, light);
  }

  const reduced = () => options.reducedMotion?.() ?? window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  return {
    async play() {
      if (destroyed) return;
      stop();
      // Measure at rest, before the entrance transform and tracking take effect.
      // Both writes happen before paint, so the title never flashes into view.
      show(1, 0);
      const box = chapter.getBoundingClientRect();
      if (!box.width || !box.height) return;
      const quiet = reduced();
      const draw = quiet ? null : prepare();
      const label = chapter.querySelector<HTMLElement>('.chapter__label');
      if (label) hold(label, 'letter-spacing', getComputedStyle(label).letterSpacing);
      if (quiet) fadeOnly();
      show(0, 0);
      if (!draw) return animate(300, ms => show(ms / 300, 0));
      return animate(reveal + dissolve, ms => {
        const k = clamp((ms - reveal) / dissolve);
        if (k < 1) draw(ms, k);
        if (k > 0) show(k, 0);
      });
    },
    async leave(ms = 500) {
      if (destroyed) return;
      stop();
      const quiet = reduced();
      const duration = quiet ? Math.min(ms, 300) : ms;
      if (!Number.isFinite(duration) || duration <= 0) return show(state.in, 1);
      if (quiet) fadeOnly();
      const from = state.out;
      return animate(duration, elapsed => show(state.in, from + (1 - from) * elapsed / duration));
    },
    reset() {
      if (destroyed) return;
      stop();
      show(0, 0);
    },
    destroy() {
      stop();
      chapter.style.pointerEvents = pointerEvents;
      overlay?.canvas.remove();
      overlay = null;
      destroyed = true;
    },
  };
}
