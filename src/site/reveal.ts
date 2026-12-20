/** Sets data-revealed on each [data-reveal] element the first time it scrolls into view. */
export function mountReveal(doc: Document = document): void {
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        (entry.target as HTMLElement).dataset.revealed = '';
        observer.unobserve(entry.target);
      }
    },
    { rootMargin: '0px 0px -8% 0px' },
  );
  doc.querySelectorAll('[data-reveal]').forEach((el) => observer.observe(el));
}
