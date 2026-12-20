import './stopdots.css';

export interface StopDots {
  setCurrent(index: number): void;
  destroy(): void;
}

export function mountStopDots(el: HTMLElement, options: { onSelect(index: number): void }): StopDots {
  const dots = [...el.querySelectorAll<HTMLAnchorElement>('[data-stop-dot]')];
  const controller = new AbortController();
  const { signal } = controller;
  let current = dots.find(dot => dot.hasAttribute('data-current'));
  let timer: number | undefined;

  dots.forEach((dot, i) => {
    dot.addEventListener('click', (event) => {
      if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      options.onSelect(i);
    }, { signal });

    dot.addEventListener('keydown', (event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      // Enter already activates the link.
      if (event.key === ' ') {
        event.preventDefault();
        if (!event.repeat) options.onSelect(i);
        return;
      }
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      const next = dots[i + (event.key === 'ArrowDown' ? 1 : -1)];
      if (!next) return;
      event.preventDefault();
      next.focus({ preventScroll: true });
    }, { signal });
  });

  function clearAnnouncement() {
    window.clearTimeout(timer);
    current?.removeAttribute('data-announce');
  }

  return {
    setCurrent(index) {
      const last = dots.length - 1;
      const i = Math.max(0, Math.min(Math.trunc(index) || 0, last));
      const dot = dots[i];
      if (!dot || dot === current) return;

      clearAnnouncement();
      current?.removeAttribute('aria-current');
      current?.removeAttribute('data-current');
      current = dot;
      dot.setAttribute('aria-current', 'location');
      dot.setAttribute('data-current', '');
      el.style.setProperty('--stop-progress', String(last ? i / last : 0));
      dot.setAttribute('data-announce', '');
      timer = window.setTimeout(() => dot.removeAttribute('data-announce'), 1600);
    },
    destroy() {
      controller.abort();
      clearAnnouncement();
    },
  };
}
