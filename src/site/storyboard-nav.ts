import './storyboard-nav.css';

export interface StoryApi {
  /** How many panels there are. */
  readonly count: number;
  /** The panel shown now, 0-based. */
  current(): number;
  /** Show this panel (clamped to 0..count-1). */
  goTo(index: number): void;
  /** Called whenever the shown panel changes; returns an unsubscribe function. */
  onChange(listener: (index: number) => void): () => void;
}

/** With no focused control, only the story at the viewport centre responds. */
function acceptsArrows(story: HTMLElement): boolean {
  const focus = document.activeElement;
  if (!focus || focus.closest('input, textarea, select, [contenteditable]:not([contenteditable="false" i])')) {
    return false;
  }
  if (focus === document.body) {
    const { top, bottom } = story.getBoundingClientRect();
    const centre = window.innerHeight / 2;
    return top <= centre && bottom >= centre;
  }

  return story.contains(focus);
}

/** Keep the controls in sync while the storyboard manages scrolling. */
export function mountStoryNav(story: HTMLElement, api: StoryApi): () => void {
  const prev = story.querySelector<HTMLButtonElement>('[data-story-prev]');
  const next = story.querySelector<HTMLButtonElement>('[data-story-next]');
  const container = story.querySelector('.story__dots');
  const controller = new AbortController();
  const { signal } = controller;
  const dots: HTMLButtonElement[] = [];

  if (container) {
    for (let i = 0; i < api.count; i++) {
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.className = 'story__dot';
      dot.setAttribute('aria-label', `Step ${i + 1} of ${api.count}`);
      dot.addEventListener('click', () => api.goTo(i), { signal });
      dots.push(dot);
    }
    container.replaceChildren(...dots);
  }

  function sync(index: number): void {
    prev?.setAttribute('aria-disabled', String(index <= 0));
    next?.setAttribute('aria-disabled', String(index >= api.count - 1));
    dots.forEach((dot, i) => {
      if (i === index) dot.setAttribute('aria-current', 'step');
      else dot.removeAttribute('aria-current');
    });
  }

  prev?.addEventListener('click', () => {
    if (prev.getAttribute('aria-disabled') !== 'true') api.goTo(api.current() - 1);
  }, { signal });
  next?.addEventListener('click', () => {
    if (next.getAttribute('aria-disabled') !== 'true') api.goTo(api.current() + 1);
  }, { signal });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    if (!acceptsArrows(story)) return;

    const target = api.current() + (event.key === 'ArrowLeft' ? -1 : 1);
    if (target < 0 || target >= api.count) return;
    event.preventDefault();
    api.goTo(target);
  }, { signal });

  sync(api.current());
  const unsubscribe = api.onChange(sync);
  return () => {
    controller.abort();
    unsubscribe();
    container?.replaceChildren();
  };
}
