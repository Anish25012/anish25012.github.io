export interface StopBar {
  /** Highlight the stop with this journey index (0 = hero: nothing highlighted). */
  setCurrent(index: number): void;
  destroy(): void;
}

export function mountStopBar(el: HTMLElement, options: { onSelect(index: number): void }): StopBar {
  const items = [...el.querySelectorAll<HTMLAnchorElement>('[data-stop-bar-item]')];
  const indices = items.map(item => Number(item.dataset.stopBarItem));
  const controller = new AbortController();
  const { signal } = controller;

  items.forEach((item, i) => {
    item.addEventListener('click', (event) => {
      if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      options.onSelect(indices[i]);
    }, { signal });

    item.addEventListener('keydown', (event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      let next: number;
      switch (event.key) {
        case 'ArrowLeft': next = i - 1; break;
        case 'ArrowRight': next = i + 1; break;
        case 'Home': next = 0; break;
        case 'End': next = items.length - 1; break;
        case ' ':
          event.preventDefault();
          if (!event.repeat) options.onSelect(indices[i]);
          return;
        default: return; // Enter activates the link through its native click.
      }
      // Keep the journey's shortcuts out of the bar, even at either end.
      event.preventDefault();
      items[next]?.focus({ preventScroll: true });
    }, { signal });
  });

  function setCurrent(index: number) {
    const position = index === 0 ? -1 : indices.indexOf(index);
    items.forEach((item, i) => {
      item.toggleAttribute('data-current', i === position);
      if (i === position) item.setAttribute('aria-current', 'step');
      else item.removeAttribute('aria-current');
    });
    // The stroke runs to the end of the current name's column (the columns differ in
    // width: one per name). The hero sits before the first one.
    // (Its share of the strip comes with the page, StopBar.astro: measuring it here made
    // the browser lay the page out as every move began.)
    const end = position < 0 ? NaN : Number(items[position].dataset.stopBarEnd);
    const progress = position < 0 ? 0 : end > 0 && end <= 1 ? end : (position + 1) / items.length;
    el.style.setProperty('--progress', String(progress));
  }

  setCurrent(0);
  return { setCurrent, destroy: () => controller.abort() };
}
