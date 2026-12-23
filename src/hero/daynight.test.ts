import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDayNight, STORAGE_KEY, type DayNightOptions } from './daynight';
import { seamFor, type Mode } from './types';

function fakeClock() {
  let time = 1000;
  let nextId = 0;
  const pending = new Map<number, (time: number) => void>();
  const raf = vi.fn((callback: (time: number) => void) => {
    const id = nextId++;
    pending.set(id, callback);
    return id;
  });
  const cancelRaf = vi.fn((id: number) => {
    pending.delete(id);
  });

  return {
    now: () => time,
    raf,
    cancelRaf,
    pending,
    step(ms: number) {
      time += ms;
      // Requests made during this frame belong to the next one.
      const callbacks = [...pending.values()];
      pending.clear();
      for (const callback of callbacks) callback(time);
    },
  };
}

function motionQuery(matches = false) {
  type Listener = (event: { matches: boolean }) => void;
  const listeners = new Set<Listener>();
  return {
    matches,
    listeners,
    addEventListener(_type: 'change', listener: Listener) {
      listeners.add(listener);
    },
    removeEventListener(_type: 'change', listener: Listener) {
      listeners.delete(listener);
    },
    change(value: boolean) {
      this.matches = value;
      for (const listener of listeners) listener({ matches: value });
    },
  };
}

function setup(options: Pick<DayNightOptions, 'storage' | 'duration'> = {}, reduce = false) {
  const root = document.createElement('div');
  root.innerHTML = `
    <button data-daynight="day" hidden>Day</button>
    <button data-daynight="night" hidden>Night</button>
    <button data-daynight="toggle">
      <span data-daynight-side="day"></span>
      <span data-daynight-side="night"></span>
    </button>
  `;
  const day = root.querySelector<HTMLButtonElement>('[data-daynight="day"]')!;
  const night = root.querySelector<HTMLButtonElement>('[data-daynight="night"]')!;
  const toggle = root.querySelector<HTMLButtonElement>('[data-daynight="toggle"]')!;
  const clock = fakeClock();
  const motion = motionQuery(reduce);
  const onSeam = vi.fn<(value: number) => void>();
  const onModeChange = vi.fn<(mode: Mode) => void>();
  const controller = createDayNight({
    root, onSeam, onModeChange, reducedMotion: motion,
    now: clock.now, raf: clock.raf, cancelRaf: clock.cancelRaf,
    ...options,
  });
  return { controller, root, day, night, toggle, clock, motion, onSeam, onModeChange };
}

afterEach(() => {
  window.localStorage.removeItem(STORAGE_KEY);
});

describe('initial mode and persistence', () => {
  it.each(['night', 'day'] as const)('restores %s without animating', (mode) => {
    window.localStorage.setItem(STORAGE_KEY, mode);
    const { controller, root, onSeam, clock } = setup();
    expect(controller.mode).toBe(mode);
    expect(root.dataset.mode).toBe(mode);
    expect(controller.seam).toBe(seamFor(mode));
    expect(onSeam).toHaveBeenCalledExactlyOnceWith(seamFor(mode));
    expect(clock.raf).not.toHaveBeenCalled();
  });

  it('ignores an invalid choice and clears it on explicit reset', () => {
    window.localStorage.setItem(STORAGE_KEY, 'sunset');
    const { controller, onSeam } = setup();
    expect(controller.mode).toBe('split');
    expect(onSeam).toHaveBeenCalledExactlyOnceWith(0.5);
    controller.resetToSplit();
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('leaves localStorage alone when persistence is disabled', () => {
    window.localStorage.setItem(STORAGE_KEY, 'night');
    const { controller } = setup({ storage: null });
    expect(controller.mode).toBe('split');
    expect(controller.seam).toBe(0.5);
    controller.set('day');
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe('night');
  });

  it('still sweeps when storage throws on reads, writes and removal', () => {
    function blocked(): never {
      throw new Error('Storage unavailable');
    }
    const storage = { getItem: blocked, setItem: blocked, removeItem: blocked };
    const { controller, clock } = setup({ storage });
    expect(controller.mode).toBe('split');
    controller.set('day');
    clock.step(900);
    expect(controller.seam).toBe(seamFor('day'));
    controller.resetToSplit();
    clock.step(900);
    expect(controller.seam).toBe(0.5);
  });

  it('saves the destination immediately and forgets it on reset', () => {
    const { controller, clock } = setup();
    controller.set('night');
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe('night');
    clock.step(900);
    controller.resetToSplit();
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(controller.mode).toBe('split');
    clock.step(450);
    expect(controller.seam).toBeCloseTo(0.22);
    clock.step(450);
    expect(controller.seam).toBe(0.5);
  });
});

describe('seam motion', () => {
  it('eases monotonically to exact day and marks only the moving frames', () => {
    const { controller, root, clock, onSeam, onModeChange } = setup();
    onSeam.mockClear();
    expect(root.hasAttribute('data-transitioning')).toBe(false);
    controller.set('day');
    expect(root.dataset.mode).toBe('day');
    expect(root.dataset.transitioning).toBe('');
    expect(onModeChange).toHaveBeenCalledExactlyOnceWith('day');

    for (const ms of [16, 209, 225, 225, 224]) clock.step(ms);
    expect(root.dataset.transitioning).toBe('');
    clock.step(1);
    const values = onSeam.mock.calls.map(([value]) => value);
    expect(values).toHaveLength(6);
    expect(values[0]).toBeCloseTo(0.5, 4);
    expect(values[1]).toBeCloseTo(0.535, 6);
    expect(values[3]).toBeCloseTo(1.025, 6);
    expect(values).toEqual([...values].sort((a, b) => a - b));
    expect(values.at(-1)).toBe(seamFor('day'));
    expect(controller.seam).toBe(seamFor('day'));
    expect(root.hasAttribute('data-transitioning')).toBe(false);
    expect(clock.pending.size).toBe(0);
  });

  it('reverses from the last visible position with a proportional duration', () => {
    const { controller, clock, onSeam } = setup();
    controller.set('night');
    clock.step(450);
    const before = controller.seam;
    expect(before).toBeCloseTo(0.22);
    onSeam.mockClear();
    controller.set('day');
    expect(controller.seam).toBe(before);
    expect(onSeam).not.toHaveBeenCalled();
    expect(clock.pending.size).toBe(1);
    clock.step(675);
    expect(controller.seam).toBeCloseTo((before + seamFor('day')) / 2);
    clock.step(675);
    expect(controller.seam).toBe(seamFor('day'));
    expect(clock.pending.size).toBe(0);
  });

  it('allows at least 250 ms and ignores a settled selection', () => {
    const { controller, clock, onSeam, onModeChange } = setup({ duration: 100 });
    controller.set('night');
    clock.step(249);
    expect(clock.pending.size).toBe(1);
    clock.step(1);
    expect(controller.seam).toBe(seamFor('night'));
    onSeam.mockClear();
    controller.set('night');
    expect(onSeam).not.toHaveBeenCalled();
    expect(onModeChange).toHaveBeenCalledExactlyOnceWith('night');
    expect(clock.pending.size).toBe(0);
  });

  it('jumps in a single update when reduced motion is enabled', () => {
    const { controller, clock, root, onSeam } = setup({}, true);
    onSeam.mockClear();
    controller.set('day');
    expect(onSeam).toHaveBeenCalledExactlyOnceWith(seamFor('day'));
    expect(clock.raf).not.toHaveBeenCalled();
    expect(root.hasAttribute('data-transitioning')).toBe(false);
  });

  it('finishes active motion and honours subsequent preference changes', () => {
    const { controller, clock, motion, root, onSeam } = setup();
    controller.set('night');
    clock.step(100);
    motion.change(true);
    expect(controller.seam).toBe(seamFor('night'));
    expect(clock.pending.size).toBe(0);
    expect(root.hasAttribute('data-transitioning')).toBe(false);
    onSeam.mockClear();
    clock.raf.mockClear();
    controller.set('day');
    expect(onSeam).toHaveBeenCalledExactlyOnceWith(seamFor('day'));
    expect(clock.raf).not.toHaveBeenCalled();
    motion.change(false);
    controller.set('night');
    expect(clock.pending.size).toBe(1);
  });
});

describe('hero controls', () => {
  it.each(['night', 'day'] as const)('selects %s from split on a pointer click on that side', (mode) => {
    const { controller, toggle, clock } = setup();
    const side = toggle.querySelector(`[data-daynight-side="${mode}"]`)!;
    side.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    expect(controller.mode).toBe(mode);
    clock.step(900);
    expect(controller.seam).toBe(seamFor(mode));
  });

  it('ignores clicks on the day side while moving to day and after settling', () => {
    const { controller, toggle, clock, onModeChange } = setup();
    const side = toggle.querySelector('[data-daynight-side="day"]')!;
    controller.set('day');
    clock.step(450);
    side.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    expect(clock.cancelRaf).not.toHaveBeenCalled();
    clock.step(450);
    side.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    expect(controller.mode).toBe('day');
    expect(onModeChange).toHaveBeenCalledExactlyOnceWith('day');
    expect(clock.pending.size).toBe(0);
  });

  it('toggles on a keyboard click even when the target is a side', () => {
    const { controller, toggle } = setup();
    const side = toggle.querySelector('[data-daynight-side="day"]')!;
    side.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 }));
    expect(controller.mode).toBe('night');
    toggle.click();
    expect(controller.mode).toBe('day');
  });

  it('toggles on a pointer click between the sides', () => {
    const { controller, toggle } = setup();
    toggle.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    expect(controller.mode).toBe('night');
  });

  it.each([[40, 'day'], [51, 'day'], [52, 'night'], [64, 'night']] as const)('before a choice, a pointer click between the icons at %i of 104 px chooses %s', (x, mode) => {
    const { controller, toggle } = setup();
    vi.spyOn(toggle, 'getBoundingClientRect').mockReturnValue({ left: 0, right: 104, width: 104, top: 0, bottom: 44, height: 44, x: 0, y: 0 } as DOMRect);
    toggle.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1, clientX: x }));
    expect(controller.mode).toBe(mode);
  });

  it('before a choice, a click sent to the centre of the switch means night, as its label says, wherever the switch sits', () => {
    const { controller, toggle } = setup();
    // (1440 px wide: the switch's left edge at 1284.16, its centre at 1336.16; the click arrives as 1336.)
    vi.spyOn(toggle, 'getBoundingClientRect').mockReturnValue({ left: 1284.16, right: 1388.16, width: 104, top: 14, bottom: 58, height: 44, x: 1284.16, y: 14 } as DOMRect);
    toggle.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1, clientX: 1336 }));
    expect(controller.mode).toBe('night');
  });

  it('after a choice, a pointer click between the icons still switches over, wherever it falls', () => {
    const { controller, toggle } = setup();
    vi.spyOn(toggle, 'getBoundingClientRect').mockReturnValue({ left: 0, right: 104, width: 104, top: 0, bottom: 44, height: 44, x: 0, y: 0 } as DOMRect);
    toggle.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1, clientX: 60 }));
    expect(controller.mode).toBe('night');
    toggle.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1, clientX: 60 }));
    expect(controller.mode).toBe('day');
  });

  it('toggles split → night → day → night and uses the full crossing time', () => {
    const { controller, toggle, clock, onModeChange } = setup();
    expect(controller.mode).toBe('split');
    toggle.click();
    clock.step(900);
    expect(controller.seam).toBe(seamFor('night'));
    controller.toggle();
    clock.step(900);
    expect(controller.seam).toBeCloseTo(0.5);
    clock.step(900);
    expect(controller.seam).toBe(seamFor('day'));
    toggle.click();
    expect(onModeChange.mock.calls).toEqual([['night'], ['day'], ['night']]);
  });

  it('updates both side buttons and the accessible toggle at selection time', () => {
    const { controller, day, night, toggle, root, clock } = setup();
    function check(mode: Mode) {
      expect(root.dataset.mode).toBe(mode);
      expect(day.hidden).toBe(mode !== 'split');
      expect(night.hidden).toBe(mode !== 'split');
      expect(toggle.getAttribute('aria-pressed')).toBe(String(mode === 'night'));
      expect(toggle.getAttribute('aria-label')).toBe(
        mode === 'night' ? 'Switch to day' : 'Switch to night',
      );
    }
    check('split');
    night.click();
    check('night');
    clock.step(900);
    controller.resetToSplit();
    check('split');
    clock.step(900);
    day.click();
    check('day');
  });

  it('removes all listeners and cancels the pending frame on disposal', () => {
    const { controller, root, day, night, toggle, clock, motion, onSeam, onModeChange } = setup();
    day.click();
    controller.dispose();
    expect(motion.listeners.size).toBe(0);
    expect(clock.cancelRaf).toHaveBeenCalledWith(0);
    expect(clock.pending.size).toBe(0);
    expect(root.hasAttribute('data-transitioning')).toBe(false);
    night.click();
    day.click();
    toggle.click();
    clock.step(1800);
    expect(onModeChange).toHaveBeenCalledExactlyOnceWith('day');
    expect(onSeam).toHaveBeenCalledExactlyOnceWith(0.5);
  });
});
