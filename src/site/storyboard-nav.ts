/**
 * Controls for one storyboard (see src/components/Storyboard.astro): previous/next
 * buttons, a dot per panel, and the arrow keys. Stub: implemented in its own task.
 *
 * DOM it works with, inside the [data-storyboard] element:
 *   .story__nav               the control bar (already in the markup)
 *     button[data-story-prev] previous panel
 *     .story__dots            empty; filled with one button per panel
 *     button[data-story-next] next panel
 *
 * Moving between panels always goes through `api.goTo`: the storyboard decides how
 * (on desktop it scrolls the page; on phones it scrolls the strip sideways).
 */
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

export function mountStoryNav(_story: HTMLElement, _api: StoryApi): () => void {
  return () => {};
}
