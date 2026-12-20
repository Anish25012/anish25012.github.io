/**
 * Marks the walkthrough step in the middle of the screen as active, on both the
 * text step and its picture, and moves the progress bar.
 */
export function mountWalkthroughs(doc: Document = document): void {
  for (const walk of doc.querySelectorAll<HTMLElement>('[data-walkthrough]')) {
    const steps = [...walk.querySelectorAll<HTMLElement>('.walk__step')];
    const panels = [...walk.querySelectorAll<HTMLElement>('.walk__panel')];
    const bar = walk.querySelector<HTMLElement>('.walk__progress-bar');
    let current = -1;

    const activate = (index: number) => {
      if (index === current) return;
      current = index;
      for (const list of [steps, panels]) {
        list.forEach((el, i) => {
          if (i === index) el.dataset.active = '';
          else delete el.dataset.active;
        });
      }
      bar?.style.setProperty('--progress', String((index + 1) / steps.length));
    };

    // A thin band across the middle of the screen: whichever step crosses it is active.
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) activate(steps.indexOf(entry.target as HTMLElement));
        }
      },
      { rootMargin: '-48% 0px -48% 0px' },
    );
    steps.forEach((s) => observer.observe(s));
    activate(0);
  }
}
