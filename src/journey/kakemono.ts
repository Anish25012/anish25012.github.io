import './kakemono.css';

export interface KakemonoState {
  /** 0 = rolled up at the top roller, 1 = fully hanging. Clamped. */
  unroll: number;
  /** 0 = the start of the content shows, 1 = the end of the content shows. Clamped. */
  read: number;
}

interface ScrollLayout {
  travel: number;
  height: number;
  scenes: { scene: HTMLElement; top: number; height: number }[];
  read?: number;
}

const layouts = new WeakMap<HTMLElement, ScrollLayout>();

function applyRead(el: HTMLElement, layout: ScrollLayout, read: number): void {
  layout.read = read;
  const start = read * layout.travel;
  const end = start + layout.height;
  el.style.setProperty('--kakemono-shift', `${-start}px`);

  for (const { scene, top, height } of layout.scenes) {
    const visible = Math.min(end, top + height) - Math.max(start, top);
    scene.toggleAttribute('data-active', height > 0 && visible >= height * 0.4);
  }
}

function layoutFor(el: HTMLElement): ScrollLayout {
  const cached = layouts.get(el);
  if (cached) return cached;

  const frame = el.querySelector<HTMLElement>('.kakemono__window')!;
  const content = el.querySelector<HTMLElement>('.kakemono__content')!;
  const layout: ScrollLayout = { travel: 0, height: 0, scenes: [] };

  // The positioned content is the scenes' offset parent, even while translated.
  function measure(): void {
    layout.height = frame.clientHeight;
    layout.travel = Math.max(0, content.scrollHeight - layout.height);
    layout.scenes = Array.from(content.querySelectorAll<HTMLElement>('[data-scene]'), scene => ({
      scene,
      top: scene.offsetTop,
      height: scene.offsetHeight,
    }));
    if (layout.read !== undefined) applyRead(el, layout, layout.read);
  }

  measure();
  layouts.set(el, layout);
  if (typeof ResizeObserver !== 'undefined') {
    const observer = new ResizeObserver(measure);
    observer.observe(content);
    observer.observe(frame);
  }
  return layout;
}

/** Applies a state to a [data-kakemono] element without remeasuring on each frame. */
export function setKakemono(el: HTMLElement, state: KakemonoState): void {
  const layout = layoutFor(el);
  const unroll = Math.max(0, Math.min(1, state.unroll));
  const read = Math.max(0, Math.min(1, state.read));
  el.style.setProperty('--unroll', String(unroll));
  el.toggleAttribute('data-unrolled', unroll > 0.98);
  if (read !== layout.read) applyRead(el, layout, read);
}

/** How far the content moves from read 0 to read 1, in CSS pixels (0 if it fits). */
export function kakemonoTravel(el: HTMLElement): number {
  return layoutFor(el).travel;
}
