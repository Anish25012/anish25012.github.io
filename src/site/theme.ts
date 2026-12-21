import type { DayNight } from '../hero/daynight';
import type { Mode } from '../hero/types';

/**
 * The page below the hero follows the hero's mode: day is light, night is dark,
 * and split (no choice yet) follows the system setting.
 */
export function applyTheme(mode: Mode, root: HTMLElement = document.documentElement): void {
  if (mode === 'split') delete root.dataset.theme;
  else root.dataset.theme = mode;
}

/** The theme the visitor sees now, resolving split through the system setting. */
export function visibleTheme(mode: Mode): 'day' | 'night' {
  if (mode !== 'split') return mode;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'night' : 'day';
}

/**
 * Wires the header: it slides in once the hero leaves the screen, and its
 * toggle switches to the opposite of the theme being shown.
 */
export function mountHeader(dayNight: DayNight, hero: HTMLElement | null, doc: Document = document): (mode: Mode) => void {
  const header = doc.querySelector<HTMLElement>('[data-site-header]');
  const toggle = doc.querySelector<HTMLButtonElement>('[data-site-toggle]');

  const sync = (mode: Mode) => {
    applyTheme(mode, doc.documentElement);
    if (!toggle) return;
    const night = visibleTheme(mode) === 'night';
    toggle.setAttribute('aria-pressed', String(night));
    toggle.setAttribute('aria-label', night ? 'Switch to day' : 'Switch to night');
  };

  toggle?.addEventListener('click', () => {
    dayNight.set(visibleTheme(dayNight.mode) === 'night' ? 'day' : 'night');
  });

  if (header && hero) {
    new IntersectionObserver(([entry]) => {
      // In the 3D journey the stops show and hide the header (the hero is a fixed layer,
      // so it always "intersects", even when the page opened straight at a later stop).
      if (doc.documentElement.hasAttribute('data-stops')) return;
      if (entry.isIntersecting) header.dataset.hidden = '';
      else delete header.dataset.hidden;
    }, { threshold: 0.15 }).observe(hero);
  } else if (header) {
    delete header.dataset.hidden;
  }

  sync(dayNight.mode);
  return sync;
}
