/**
 * The hanging scroll (kakemono) a project's story is painted on: see
 * src/components/journey/Kakemono.astro. Stub: implemented in its own task.
 */
export interface KakemonoState {
  /** 0 = rolled up at the top roller, 1 = fully hanging. Clamped. */
  unroll: number;
  /** 0 = the start of the content shows, 1 = the end of the content shows. Clamped. */
  read: number;
}

/** Applies a state to a [data-kakemono] element. Cheap enough to call every frame. */
export function setKakemono(_el: HTMLElement, _state: KakemonoState): void {}

/** How far the content moves from read 0 to read 1, in CSS pixels (0 if it fits). */
export function kakemonoTravel(_el: HTMLElement): number {
  return 0;
}
