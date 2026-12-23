/**
 * Has the visitor moved the page by hand (the wheel, a finger, a scrolling key) since the
 * address last named a place?
 *
 * The journey asks as it mounts (stops.ts). Until then the page is an ordinary scrolling
 * one, and an address that names a stop (a header link clicked on the plain page, a reload
 * at a stop, a shared link) only says where the visitor was sent, not where they have
 * scrolled on to since. So this listens from the page's first script (index.astro imports
 * it), long before the journey's own code arrives.
 *
 * Scrolls the page makes itself (to a link's target, a restored position) are not hands.
 * Nor, for want of an event, is a drag of the scrollbar: the link then counts, as it used to.
 */
const KEYS = new Set(['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' ']);
let moved = false;

if (typeof window !== 'undefined') {
  const hand = () => { moved = true; };
  window.addEventListener('wheel', (e) => { if (!e.ctrlKey) hand(); }, { passive: true, capture: true });
  window.addEventListener('touchmove', hand, { passive: true, capture: true });
  window.addEventListener('keydown', (e) => { if (KEYS.has(e.key)) hand(); }, { passive: true, capture: true });
  // A new place named: from here the address speaks for the visitor again.
  window.addEventListener('hashchange', forgetMoves);
}

export function visitorMoved(): boolean {
  return moved;
}

export function forgetMoves(): void {
  moved = false;
}
