import { SEAM_WIDTH, seamFor, type Mode } from './types';

/** Keep the visitor's choice independent of other site preferences. */
export const STORAGE_KEY = 'aj-portfolio-mode';

/** Only the motion preference and its changes affect the seam. */
export interface ReducedMotionQuery {
  matches: boolean;
  addEventListener?(type: 'change', listener: (e: { matches: boolean }) => void): void;
  removeEventListener?(type: 'change', listener: (e: { matches: boolean }) => void): void;
}

/** Keep rendering and browser services separate so the scene can supply its own clock. */
export interface DayNightOptions {
  /** Scope the controls and mode attributes to this hero. */
  root: HTMLElement;
  /** Pass each position to the scene's shared uSeam uniform. */
  onSeam: (seam: number) => void;
  /** Notify the scene as soon as the destination changes. */
  onModeChange?: (mode: Mode) => void;
  /** Use localStorage by default or null to disable persistence. */
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
  /** Defaults to the browser's reduced motion preference. */
  reducedMotion?: ReducedMotionQuery;
  /** Allow 1800 ms by default for a full crossing, including both soft edges. */
  duration?: number;
  /** Supply a clock with the same time origin as the frame timestamps. */
  now?: () => number;
  raf?: (cb: (t: number) => void) => number;
  cancelRaf?: (id: number) => void;
}

/** The selected mode can change before the visible seam reaches it. */
export interface DayNight {
  readonly mode: Mode;
  readonly seam: number;
  set(mode: 'day' | 'night'): void;
  /** Choose night from split, then alternate between the two full scenes. */
  toggle(): void;
  /** Restore the first-visit view and forget the stored choice. */
  resetToSplit(): void;
  dispose(): void;
}

/** Start and finish at rest so the seam settles smoothly at either edge. */
export function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t ** 3 : 1 - 4 * (1 - t) ** 3;
}

/** Keep the hero controls, saved preference and shader position in sync. */
export function createDayNight(options: DayNightOptions): DayNight {
  const {
    root,
    onSeam,
    onModeChange,
    duration = 1800,
    reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)'),
    now = () => performance.now(),
    raf = (cb) => requestAnimationFrame(cb),
    cancelRaf = (id) => cancelAnimationFrame(id),
  } = options;

  let storage = options.storage;
  let mode: Mode = 'split';
  try {
    if (storage === undefined) storage = window.localStorage;
    const saved = storage?.getItem(STORAGE_KEY);
    if (saved === 'day' || saved === 'night') mode = saved;
  } catch {
    // Private browsing can block even the localStorage getter.
  }

  const controls = root.querySelectorAll<HTMLElement>('[data-daynight]');
  let reduceMotion = reducedMotion?.matches ?? false;
  let seam = seamFor(mode);
  let frame: number | undefined;
  let from = seam;
  let target = seam;
  let start = 0;
  let travelTime = 0;

  function syncControls() {
    root.dataset.mode = mode;
    const night = mode === 'night';
    for (const control of controls) {
      const action = control.dataset.daynight;
      if (action === 'toggle') {
        control.setAttribute('aria-pressed', String(night));
        control.setAttribute('aria-label', night ? 'Switch to day' : 'Switch to night');
      } else if (action === 'day' || action === 'night') {
        control.hidden = mode !== 'split';
      }
    }
  }

  function stop() {
    if (frame !== undefined) cancelRaf(frame);
    frame = undefined;
    delete root.dataset.transitioning;
  }

  function finish() {
    stop();
    seam = target;
    onSeam(seam);
  }

  function tick(time: number) {
    frame = undefined;
    const progress = Math.max(0, time - start) / travelTime;
    if (progress >= 1) {
      finish();
      return;
    }
    seam = from + (target - from) * easeInOutCubic(progress);
    frame = raf(tick);
    onSeam(seam);
  }

  function persist(next: Mode) {
    try {
      if (next === 'split') storage?.removeItem(STORAGE_KEY);
      else storage?.setItem(STORAGE_KEY, next);
    } catch {
      // A blocked write must leave the controls usable for this visit.
    }
  }

  function change(next: Mode) {
    const changed = mode !== next;
    // A reset also clears any unreadable or invalid choice from a previous visit.
    if (next === 'split' || changed) persist(next);
    if (!changed && frame === undefined) return;
    stop();
    mode = next;
    syncControls();
    target = seamFor(mode);
    const animate = !reduceMotion && target !== seam;
    if (animate) {
      // Reverse from the last rendered position, even between frames.
      from = seam;
      travelTime = Math.max(250, duration * Math.abs(target - from) / (1 + 2 * SEAM_WIDTH));
      start = now();
      root.dataset.transitioning = '';
      frame = raf(tick);
    }
    if (changed) onModeChange?.(mode);
    if (!animate) finish();
  }

  function toggle() {
    change(mode === 'night' ? 'day' : 'night');
  }

  function onClick(this: HTMLElement, event: MouseEvent) {
    const action = this.dataset.daynight;
    if (action === 'toggle') {
      let side = event.detail > 0 && event.target instanceof Element
        ? event.target.closest<HTMLElement>('[data-daynight-side]')?.dataset.daynightSide
        : undefined;
      // Before a choice the switch offers both, the sun on its left half and the moon on
      // its right: a click between the two icons (where its thumb rests) goes by the half
      // it fell in. It used to mean night, even just beside the sun.
      if (!side && event.detail > 0 && mode === 'split') {
        const box = this.getBoundingClientRect();
        // (The very centre stays night, as the switch's label says: a click sent to the
        // middle of the control, by voice control say, arrives as a whole pixel.)
        if (box.width > 0) side = event.clientX < Math.floor(box.left + box.width / 2) ? 'day' : 'night';
      }
      if (side === 'day' || side === 'night') {
        if (side !== mode) change(side);
      } else {
        toggle();
      }
    } else if (action === 'day' || action === 'night') change(action);
  }

  function onMotionChange(event: { matches: boolean }) {
    reduceMotion = event.matches;
    if (reduceMotion && frame !== undefined) finish();
  }

  delete root.dataset.transitioning;
  syncControls();
  for (const control of controls) control.addEventListener('click', onClick);
  reducedMotion?.addEventListener?.('change', onMotionChange);
  onSeam(seam);

  return {
    get mode() { return mode; },
    get seam() { return seam; },
    set: change,
    toggle,
    resetToSplit: () => change('split'),
    dispose() {
      stop();
      for (const control of controls) control.removeEventListener('click', onClick);
      reducedMotion?.removeEventListener?.('change', onMotionChange);
    },
  };
}
