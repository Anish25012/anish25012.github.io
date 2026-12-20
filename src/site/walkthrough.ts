/**
 * Marks the walkthrough step at the activation line as active, on both the text
 * step and its picture, and moves the progress bar.
 *
 * The line is the middle of the screen on wide layouts. On narrow ones the stage
 * sticks to the top and covers the upper part of the screen, so the line sits in
 * the middle of the space below it instead. Keep NARROW in step with the CSS in
 * Walkthrough.astro.
 */
const NARROW = '(max-width: 820px)';

/** The activation line, as a fraction of the viewport height from the top. */
export function activationLine(narrow: boolean): number {
  return narrow ? 0.72 : 0.5;
}

export function mountWalkthroughs(doc: Document = document): void {
  const query = doc.defaultView?.matchMedia(NARROW);
  for (const walk of doc.querySelectorAll<HTMLElement>('[data-walkthrough]')) {
    const steps = [...walk.querySelectorAll<HTMLElement>('.walk__step')];
    const panels = [...walk.querySelectorAll<HTMLElement>('.walk__panel')];
    const bar = walk.querySelector<HTMLElement>('.walk__progress-bar');
    let current = -1;
    let observer: IntersectionObserver | undefined;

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

    // A thin band across the screen at the activation line: whichever step crosses it is active.
    const observe = () => {
      observer?.disconnect();
      const line = activationLine(!!query?.matches) * 100;
      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) activate(steps.indexOf(entry.target as HTMLElement));
          }
        },
        { rootMargin: `-${line - 2}% 0px -${100 - line - 2}% 0px` },
      );
      steps.forEach((s) => observer!.observe(s));
    };
    observe();
    query?.addEventListener('change', observe);
    activate(0);
  }
}
