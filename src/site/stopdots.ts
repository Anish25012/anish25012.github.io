/**
 * CONTRACT (stub; the full version is built in codex/stopdots).
 * Clicking a dot calls onSelect(i) and does not follow the link (the stop
 * controller flies there). setCurrent marks one dot with aria-current="location".
 */
export interface StopDots {
  setCurrent(index: number): void;
  destroy(): void;
}

export function mountStopDots(el: HTMLElement, options: { onSelect(index: number): void }): StopDots {
  const dots = [...el.querySelectorAll<HTMLAnchorElement>('[data-stop-dot]')];
  const click = (e: MouseEvent) => {
    const a = (e.target as Element).closest<HTMLAnchorElement>('[data-stop-dot]');
    if (!a) return;
    e.preventDefault();
    options.onSelect(Number(a.dataset.stopDot));
  };
  el.addEventListener('click', click);
  return {
    setCurrent(index) { dots.forEach((d, i) => (i === index ? d.setAttribute('aria-current', 'location') : d.removeAttribute('aria-current'))); },
    destroy() { el.removeEventListener('click', click); },
  };
}
