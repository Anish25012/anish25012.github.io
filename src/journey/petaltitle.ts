/**
 * Sakura petals swirl in and gather into a chapter title's letters, then the real
 * HTML title (ChapterTitle.astro, driven by setChapter) settles in as they fade.
 *
 * CONTRACT (stub; the full version is built in codex/petaltitle).
 */
import { setChapter } from './chapter';

export interface PetalTitleOptions {
  /** Night look (warmer, glowing petals). Read at each play. */
  night?: () => boolean;
  /** Fewer petals (phones). */
  light?: boolean;
  reducedMotion?: () => boolean;
}

export interface PetalTitle {
  /** Plays the gather; resolves when the HTML title is fully in (in = 1). */
  play(): Promise<void>;
  /** Fades the title away over `ms` (out 0 → 1); resolves when done. */
  leave(ms?: number): Promise<void>;
  /** Back to hidden (in 0, out 0), with no petals. */
  reset(): void;
  destroy(): void;
}

export function mountPetalTitle(chapter: HTMLElement, _options: PetalTitleOptions = {}): PetalTitle {
  return {
    async play() { setChapter(chapter, { in: 1, out: 0 }); },
    async leave() { setChapter(chapter, { in: 1, out: 1 }); },
    reset() { setChapter(chapter, { in: 0, out: 0 }); },
    destroy() {},
  };
}
