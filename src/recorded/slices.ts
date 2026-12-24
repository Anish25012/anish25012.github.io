import { coverBox, halfMatrix, type HalfFrame, type MoveTrack, type Tracks } from './tracks';

/**
 * The opening's text during a recorded move.
 *
 * In a clip of a move (see stage.ts) the cut and the opening's two halves are part of the
 * picture. The name and the text are not: they are the page's own, laid out for this
 * window, at this zoom, in the visitor's fonts, so they cannot be filmed in. Instead each
 * half's text is a small layer of its own, cut along the recorded line, and placed every
 * frame where the recording says that half is. Two layers of text moving with the video:
 * no pictures, no glows, nothing else live.
 */
export interface Slices {
  /** Lays the text out along `track`'s cut line. Call while idle: the layers are drawn here, not at the click. */
  prepare(track: MoveTrack): void;
  /** Shows the layers where `frame` has the halves (null: the halves have gone). */
  place(frame: HalfFrame | null): void;
  /** Out of sight but kept drawn, whole, for the next move from the opening. */
  rest(): void;
  hide(): void;
}

/** The text stops this far short of the cut line (px), so the blade's bright core shows between the halves as it does live. */
const GAP = 2;
/** Room round the text for its shadows and glow (px). */
const PAD = 72;

export function createSlices(root: HTMLElement, tracks: Tracks): Slices {
  // A shallow copy of the hero, so the copied text keeps the hero's styles (as the live cut's does).
  const overlay = root.cloneNode(false) as HTMLElement;
  for (const name of ['id', 'data-hero', 'aria-label', 'aria-labelledby', 'role', 'data-ready', 'data-sliced', 'data-tier']) overlay.removeAttribute(name);
  overlay.classList.add('slices');
  overlay.setAttribute('aria-hidden', 'true');
  overlay.hidden = true;
  document.body.append(overlay);

  let built = '';
  let box = { left: 0, top: 0 };
  let halves: HTMLDivElement[] = [];

  return {
    prepare(track) {
      const vw = innerWidth;
      const vh = innerHeight;
      overlay.dataset.mode = root.dataset.mode ?? '';
      overlay.style.cssText = root.style.cssText;
      const texts = [...root.querySelectorAll<HTMLElement>('.hero__copy, .hero__decoration')].map((el) => ({ el, r: el.getBoundingClientRect() }));
      // (Where the text is, too: it is laid out early, and a font arriving later moves it.)
      const key = `${vw}x${vh}:${track.line.join(',')}:${texts.map((t) => [t.r.left, t.r.top, t.r.width, t.r.height].map(Math.round).join(' ')).join(',')}`;
      if (key === built) return;
      built = key;
      overlay.replaceChildren();
      if (!texts.length) { halves = []; return; }
      const left = Math.floor(Math.min(...texts.map((t) => t.r.left)) - PAD);
      const top = Math.floor(Math.min(...texts.map((t) => t.r.top)) - PAD);
      const right = Math.ceil(Math.max(...texts.map((t) => t.r.right)) + PAD);
      const bottom = Math.ceil(Math.max(...texts.map((t) => t.r.bottom)) + PAD);
      box = { left, top };
      // The recorded line, on this screen.
      const cov = coverBox(tracks.width, tracks.height, vw, vh);
      const [x1, y1, x2, y2] = track.line.map((v, i) => v * cov.k + (i % 2 ? cov.y : cov.x));
      const length = Math.hypot(x2 - x1, y2 - y1);
      const dx = (x2 - x1) / length;
      const dy = (y2 - y1) / length;
      // The normal pointing up and to the left: the first half's side.
      const nx = dy;
      const ny = -dx;
      const far = Math.hypot(vw, vh) * 3;
      halves = ([1, -1] as const).map((side) => {
        const el = document.createElement('div');
        el.className = 'slices__half';
        Object.assign(el.style, { left: `${left}px`, top: `${top}px`, width: `${right - left}px`, height: `${bottom - top}px` });
        // (The outline is on an inner box, so it is part of the layer's picture: the layer
        // itself only ever moves and fades.)
        const inner = document.createElement('div');
        inner.className = 'slices__clip';
        const corner = (x: number, y: number, out: number) => `${(x + nx * side * out - left).toFixed(1)}px ${(y + ny * side * out - top).toFixed(1)}px`;
        inner.style.clipPath = `polygon(${corner(x1, y1, GAP)}, ${corner(x2, y2, GAP)}, ${corner(x2, y2, far)}, ${corner(x1, y1, far)})`;
        for (const t of texts) {
          const copy = t.el.cloneNode(true) as HTMLElement;
          copy.querySelectorAll('[id]').forEach((node) => node.removeAttribute('id'));
          Object.assign(copy.style, {
            position: 'absolute', margin: '0', left: `${t.r.left - left}px`, top: `${t.r.top - top}px`, width: `${t.r.width}px`, height: `${t.r.height}px`,
          });
          inner.append(copy);
        }
        el.append(inner);
        overlay.append(el);
        return el;
      });
    },

    place(frame) {
      if (!frame || !halves.length) { overlay.hidden = true; return; }
      overlay.hidden = false;
      halves.forEach((el, i) => {
        const m = halfMatrix(tracks, innerWidth, innerHeight, frame, i as 0 | 1, box.left, box.top);
        el.style.transform = `matrix(${m.s.toFixed(5)}, 0, 0, ${m.s.toFixed(5)}, ${m.x.toFixed(2)}, ${m.y.toFixed(2)})`;
        // (Never quite nothing: a layer at exactly 0 is let go, and would be drawn again as it returns.)
        el.style.opacity = Math.max(0.002, m.opacity).toFixed(3);
      });
    },

    rest() {
      overlay.hidden = !halves.length;
      // (Each layer all but invisible, where it will start from: only the layers' own
      // strength and place ever change, so the browser never has to draw them again.)
      for (const el of halves) { el.style.transform = 'none'; el.style.opacity = '0.002'; }
    },

    hide() {
      overlay.hidden = true;
    },
  };
}
