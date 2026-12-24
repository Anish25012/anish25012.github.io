/**
 * The plain numbers behind the two scene easter eggs (src/eggs) and the petals' shape,
 * shared by the live scenes (petals.ts here, src/world/petals.ts, src/world/fireflies.ts)
 * and the recorded mode's 2D version (src/recorded/eggs.ts), which must not load Three.js.
 */

/** The right edge of a petal of length 1, from its base to the cleft at its tip. The left mirrors it. */
export const PETAL_EDGE: readonly (readonly [number, number])[] = [
  [0, -0.5], [0.13, -0.43], [0.24, -0.29], [0.32, -0.1], [0.35, 0.1],
  [0.32, 0.29], [0.24, 0.43], [0.14, 0.5], [0.065, 0.49], [0, 0.4],
];

/** How long the gust over the lake lasts (s). */
export const GUST_SECONDS = 5.5;

/** The gust's strength `s` seconds in: rises over 0.6 s, holds, and settles by 5.5 s. */
export const gustAt = (s: number): number =>
  s < 0 || s > GUST_SECONDS ? 0 : Math.min(1, s / 0.6) * Math.min(1, (GUST_SECONDS - s) / 3.5) ** 2;

/** How long the storm in the grove lasts (s). */
export const STORM_SECONDS = 6;

/** The storm's strength, `k` (0 to 1) of the way through it. */
export const stormAt = (k: number): number => (k < 0 || k > 1 ? 0 : Math.sin(Math.PI * k) ** 0.6);

/** How long the fireflies take to gather, hold the character and drift apart (s). */
export const GATHER_SECONDS = 7.1;

/** How far the fireflies have gathered `t` seconds in: rise over 1.6 s, hold for 3 s, drift apart over 2.5 s. */
export const gatherAt = (t: number): number =>
  t < 0 ? 0 : t < 1.6 ? t / 1.6 : t < 4.6 ? 1 : Math.max(0, 1 - (t - 4.6) / 2.5);
