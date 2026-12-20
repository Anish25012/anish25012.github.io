/**
 * A painted folding screen (byobu) that holds one project: panel 1 is the summary,
 * tags and links; each next panel is one step; the last may be the live demo.
 * Markup: src/components/journey/Byobu.astro + ByobuPanel.astro.
 *
 * CONTRACT (stub; the full version is built in codex/byobu).
 * - Exactly one panel has `data-active` at a time (demos play while their panel has it).
 * - `setOpen(0..1)` drives the arrival: 0 = folded shut (not shown), 1 = unfolded on panel 1.
 * - Buttons [data-byobu-prev]/[data-byobu-next], the counter [data-byobu-count],
 *   ArrowLeft/ArrowRight while focus is inside, a click on a panel (not on a link or
 *   button) and a sideways swipe all move between panels.
 */
export interface ByobuOptions {
  /** Called after the current panel changes. */
  onChange?(index: number, count: number): void;
}

export interface Byobu {
  readonly count: number;
  readonly index: number;
  /** Show panel i (clamped). */
  go(index: number): void;
  /** Returns false (and does nothing) at the last panel. */
  next(): boolean;
  /** Returns false (and does nothing) at the first panel. */
  prev(): boolean;
  /** 0 = folded shut, 1 = unfolded. Clamped. */
  setOpen(amount: number): void;
  destroy(): void;
}

export function mountByobu(el: HTMLElement, options: ByobuOptions = {}): Byobu {
  const panels = [...el.querySelectorAll<HTMLElement>('[data-byobu-panel]')];
  const count = panels.length;
  const counter = el.querySelector<HTMLElement>('[data-byobu-count]');
  let index = 0;
  const show = () => {
    panels.forEach((p, i) => p.toggleAttribute('data-active', i === index));
    if (counter) counter.textContent = `${index + 1} / ${count}`;
    options.onChange?.(index, count);
  };
  const api: Byobu = {
    get count() { return count; },
    get index() { return index; },
    go(i) { index = Math.max(0, Math.min(count - 1, Math.round(i))); show(); },
    next() { if (index >= count - 1) return false; api.go(index + 1); return true; },
    prev() { if (index <= 0) return false; api.go(index - 1); return true; },
    setOpen(amount) { el.style.setProperty('--byobu-open', String(Math.max(0, Math.min(1, amount)))); },
    destroy() {},
  };
  show();
  return api;
}
