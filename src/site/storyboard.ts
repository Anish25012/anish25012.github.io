import { mountStoryNav, type StoryApi } from './storyboard-nav';

/**
 * Drives each storyboard (src/components/Storyboard.astro).
 *
 * Wide screens: the strip is pinned while the page scrolls through its section, and
 * the scroll position moves it sideways. Each panel holds still for the middle part
 * of its stretch of scroll, so the words are read standing still, and glides to the
 * next in between. Narrow screens: the strip is a native sideways scroller.
 *
 * Marks the panel in view with data-active (the demos play while it is set) and hands
 * the controls a small API (see storyboard-nav.ts).
 */

/** Keep in step with the media query in Storyboard.astro. */
const WIDE = '(min-width: 821px)';

/** How much of each panel's stretch of scroll is spent gliding (the rest it holds). */
const GLIDE = 0.55;

export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/**
 * Where the strip is, in panels (0 = first panel centred), for a scroll progress
 * through the pinned section from 0 to 1. Holds at each panel, glides between.
 */
export function panelPosition(progress: number, count: number): number {
  if (count < 2) return 0;
  const s = clamp(progress, 0, 1) * (count - 1);
  const i = Math.min(count - 2, Math.floor(s));
  const f = s - i;
  const a = (1 - GLIDE) / 2;
  const t = clamp((f - a) / GLIDE, 0, 1);
  return i + t * t * (3 - 2 * t);
}

/** The scroll progress (0..1) at which panel `index` holds still in the middle. */
export function progressForPanel(index: number, count: number): number {
  return count < 2 ? 0 : clamp(index, 0, count - 1) / (count - 1);
}

export function mountStoryboards(doc: Document = document): void {
  const win = doc.defaultView;
  if (!win) return;
  const wide = win.matchMedia(WIDE);
  const motion = win.matchMedia('(prefers-reduced-motion: reduce)');

  for (const story of doc.querySelectorAll<HTMLElement>('[data-storyboard]')) {
    const track = story.querySelector<HTMLElement>('.story__track');
    const panels = [...story.querySelectorAll<HTMLElement>('.story__panel')];
    if (!track || !panels.length) continue;
    const count = panels.length;
    const listeners = new Set<(index: number) => void>();
    let current = -1;
    let stride = 0;

    const activate = (index: number) => {
      if (index === current) return;
      current = index;
      panels.forEach((p, i) => p.toggleAttribute('data-active', i === index));
      for (const l of listeners) l(index);
    };

    const measure = () => {
      stride = count > 1 ? panels[1].offsetLeft - panels[0].offsetLeft : 0;
    };

    /** Progress of the page's scroll through the pinned section, 0..1. */
    const progress = () => {
      const r = story.getBoundingClientRect();
      const travel = r.height - win.innerHeight;
      return travel > 0 ? clamp(-r.top / travel, 0, 1) : 0;
    };

    const update = () => {
      if (wide.matches) {
        const x = panelPosition(progress(), count);
        track.style.setProperty('--story-x', `${(-x * stride).toFixed(1)}px`);
        activate(Math.round(x));
      } else {
        track.style.removeProperty('--story-x');
        if (stride > 0) activate(clamp(Math.round(track.scrollLeft / stride), 0, count - 1));
      }
    };

    const api: StoryApi = {
      count,
      current: () => Math.max(0, current),
      goTo(index) {
        const i = clamp(Math.round(index), 0, count - 1);
        const behavior: ScrollBehavior = motion.matches ? 'instant' : 'smooth';
        if (wide.matches) {
          const top = story.getBoundingClientRect().top + win.scrollY;
          const travel = story.offsetHeight - win.innerHeight;
          win.scrollTo({ top: top + travel * progressForPanel(i, count), behavior });
        } else {
          track.scrollTo({ left: i * stride, behavior });
        }
      },
      onChange(listener) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    };

    let frame = 0;
    const schedule = () => {
      if (!frame) frame = win.requestAnimationFrame(() => { frame = 0; update(); });
    };
    win.addEventListener('scroll', schedule, { passive: true });
    track.addEventListener('scroll', schedule, { passive: true });
    new ResizeObserver(() => { measure(); update(); }).observe(track);
    wide.addEventListener('change', () => { measure(); update(); });

    // Focus moving into a panel off to the side (tabbing): bring that panel into view.
    track.addEventListener('focusin', (e) => {
      const panel = (e.target as Element).closest<HTMLElement>('.story__panel');
      const i = panel ? panels.indexOf(panel) : -1;
      if (i >= 0 && i !== current) api.goTo(i);
    });

    measure();
    update();
    if (current < 0) activate(0);
    mountStoryNav(story, api);
  }
}
