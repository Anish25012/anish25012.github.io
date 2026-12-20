import './byobu.css';

/**
 * A painted folding screen (byobu) that holds one project: panel 1 is the summary,
 * tags and links; each next panel is one step; the last may be the live demo.
 * Markup: src/components/journey/Byobu.astro + ByobuPanel.astro.
 *
 * Contract:
 * - Exactly one panel has `data-active` at a time (demos play while their panel has it).
 * - `setOpen(0..1)` drives the arrival: 0 = folded shut, 1 = unfolded on panel 1.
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
  const strip = el.querySelector<HTMLElement>('.byobu__panels') ?? panels[0]?.parentElement ?? el;
  const previous = el.querySelector<HTMLButtonElement>('[data-byobu-prev]');
  const next = el.querySelector<HTMLButtonElement>('[data-byobu-next]');
  const doc = el.ownerDocument;
  const root = doc.documentElement;
  const controller = new AbortController();
  const { signal } = controller;
  let folding = root.hasAttribute('data-stops');
  let index = 0;
  let start: PointerEvent | undefined;
  let dragged = false;

  function render() {
    const focus = doc.activeElement;
    const losingFocus = folding && panels.some((p, i) => i !== index && p.contains(focus));
    panels.forEach((panel, i) => {
      const offset = i - index;
      panel.toggleAttribute('data-active', !offset);
      panel.toggleAttribute('inert', folding && !!offset);
      // Each pair shares a front hinge. Its two faces fold in opposite directions.
      if (offset) {
        panel.toggleAttribute('data-left', offset < 0);
        panel.toggleAttribute('data-return', Math.abs(offset) % 2 === 0);
        panel.style.setProperty('--pair', String(Math.floor(Math.abs(offset) / 2)));
      }
    });
    strip.style.setProperty('--balance', String(index - (count - 1) / 2));
    if (counter) counter.textContent = `${index + 1} / ${count}`;
    if (previous) previous.disabled = index === 0;
    if (next) next.disabled = index >= count - 1;
    if (losingFocus || (focus === previous && previous?.disabled) || (focus === next && next?.disabled)) {
      strip.focus({ preventScroll: true });
    }
  }

  function change(i: number, scroll: boolean) {
    if (i === index || !panels[i]) return false;
    index = i;
    render();
    if (scroll && !folding) {
      panels[index].scrollIntoView?.({ inline: 'start', block: 'nearest' });
    }
    options.onChange?.(index, count);
    return true;
  }

  function followScroll() {
    if (folding) return;
    const { left, right } = strip.getBoundingClientRect();
    let best = index;
    let visible = 0;
    panels.forEach((panel, i) => {
      const rect = panel.getBoundingClientRect();
      const width = Math.round(Math.min(right, rect.right) - Math.max(left, rect.left));
      // Several panels can be fully visible. Prefer the first in reading order.
      if (width > visible) {
        visible = width;
        best = i;
      }
    });
    change(best, false);
  }

  const observer = new MutationObserver(() => {
    const enabled = root.hasAttribute('data-stops');
    if (enabled === folding) return;
    folding = enabled;
    start = undefined;
    render();
    // All screens switch together. Move only this strip, never the document.
    strip.scrollLeft = folding || !panels.length ? 0 : panels[index].offsetLeft - panels[0].offsetLeft;
  });

  const api: Byobu = {
    get count() { return count; },
    get index() { return index; },
    go(i) { change(Math.max(0, Math.min(count - 1, Math.round(i))), true); },
    next() { return change(index + 1, true); },
    prev() { return change(index - 1, true); },
    setOpen(amount) { el.style.setProperty('--byobu-open', String(Math.max(0, Math.min(1, amount)))); },
    destroy() {
      controller.abort();
      observer.disconnect();
    },
  };

  previous?.addEventListener('click', api.prev, { signal });
  next?.addEventListener('click', api.next, { signal });
  strip.addEventListener('scroll', followScroll, { signal, passive: true });
  el.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable]')) return;
    if ((event.key === 'ArrowRight' && api.next()) || (event.key === 'ArrowLeft' && api.prev())) {
      event.preventDefault();
    }
  }, { signal });

  el.addEventListener('pointerdown', event => {
    dragged = false;
    start = event.pointerType === 'touch' || event.pointerType === 'pen' ? event : undefined;
  }, { signal });
  el.addEventListener('pointercancel', () => { start = undefined; }, { signal });
  el.addEventListener('pointerup', event => {
    if (!start || start.pointerId !== event.pointerId) return;
    const dx = event.clientX - start.clientX;
    const dy = event.clientY - start.clientY;
    const elapsed = event.timeStamp - start.timeStamp;
    start = undefined;
    // In the strip the browser owns horizontal panning, including momentum.
    dragged = Math.max(Math.abs(dx), Math.abs(dy)) > 12;
    if (!folding || elapsed > 600 || Math.abs(dx) <= 40 || Math.abs(dx) <= 1.5 * Math.abs(dy)) return;
    if (dx < 0) api.next();
    else api.prev();
  }, { signal });

  el.addEventListener('click', event => {
    if (!(event.target instanceof Element) || event.defaultPrevented) return;
    if (dragged && event.detail) return;
    const panel = event.target.closest<HTMLElement>('[data-byobu-panel]');
    if (panel) {
      if (event.target.closest('a, button, input, textarea, select, label, [contenteditable]')) return;
      if (doc.getSelection()?.isCollapsed === false) return;
      if (panel === panels[index]) api.next();
      else api.go(panels.indexOf(panel));
    } else if (folding && event.target.closest('.byobu__stage')) {
      // Browsers retarget clicks on inert leaves to the stage.
      const hit = panels.findIndex(p => {
        const rect = p.getBoundingClientRect();
        return event.clientX >= rect.left && event.clientX < rect.right &&
          event.clientY >= rect.top && event.clientY < rect.bottom;
      });
      if (hit !== -1) api.go(hit);
    }
  }, { signal });

  strip.style.setProperty('--neighbours', String(Math.max(1, count - 1)));
  observer.observe(root, { attributes: true, attributeFilter: ['data-stops'] });
  render();
  options.onChange?.(index, count);
  return api;
}
