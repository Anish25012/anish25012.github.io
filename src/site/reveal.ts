/** Skip the entrance, including any delay already in progress. */
export function revealNow(el: Element): void {
  el.removeAttribute('data-reveal-pending');
  el.setAttribute('data-revealed', '');
}

export function mountReveal(doc: Document = document): void {
  const win = doc.defaultView;
  const motion = win?.matchMedia?.('(prefers-reduced-motion: reduce)');
  const elements = doc.querySelectorAll('[data-reveal]:not([data-revealed])');
  if (!win?.IntersectionObserver || motion?.matches) {
    elements.forEach(revealNow);
    return;
  }

  const observer = new win.IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      // Only hide after the observer confirms the element is off screen.
      // This also handles restored scroll positions and clipped containers.
      if (!target.hasAttribute('data-revealed')) {
        if (!isIntersecting) {
          target.setAttribute('data-reveal-pending', '');
          continue;
        }
        const animate = target.hasAttribute('data-reveal-pending');
        target.removeAttribute('data-reveal-pending');
        target.setAttribute('data-revealed', animate ? 'animate' : '');
      }
      observer.unobserve(target);
    }
  });

  for (const el of elements) {
    if (el.getAttribute('data-reveal') === 'stagger') {
      Array.from(el.children).forEach((child, i) => {
        if (child instanceof win.HTMLElement || child instanceof win.SVGElement) {
          child.style.setProperty('--reveal-step', String(Math.min(i * 70, 600)));
        }
      });
    }
    observer.observe(el);
  }
  motion?.addEventListener('change', () => {
    observer.disconnect();
    elements.forEach(revealNow);
  }, { once: true });
}
