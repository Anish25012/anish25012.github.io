/**
 * The ink animation's timeline, in ms after its start. The engine draws the canvas side
 * by it (in the worker); sequence.ts times the page's side (the reveal of the real text,
 * the seal, the tagline) by it, from the same start.
 *
 * The full show: a drop falls into the lake and blooms, a giant stroke sweeps through,
 * then a brush paints the name and its katakana in liquid gold (name, kana), the gold
 * dries to a matte finish (dry), and a bright shine sweeps left to right across it
 * (reveal): the serif name appears right behind the light. The canvas stays up until the
 * reveal has finished and its effects have faded after settle (600 ms): done by 4.5 s.
 */
export const FULL = {
  drop: 0,
  splash: 470,
  sweep: [480, 840] as const,
  name: [800, 2600] as const,
  kana: [2200, 2900] as const,
  dry: [2650, 3350] as const,
  reveal: [3350, 4050] as const,
  seal: 3950,
  tagline: 4000,
  settle: 3900,
};

/** The quick version (return visits, and back at the hero): one sweep reveals the name. */
export const QUICK = {
  sweep: [0, 450] as const,
  dry: [300, 650] as const,
  reveal: [650, 1100] as const,
  seal: 1000,
  tagline: 1000,
  settle: 1000,
};

/** The reveal's easing, shared by the canvas's shine and the page's wipe so they move as one. */
export const REVEAL_EASE = [0.45, 0, 0.55, 1] as const;
export const REVEAL_EASE_CSS = `cubic-bezier(${REVEAL_EASE.join(', ')})`;

/** The CSS cubic-bezier timing function (x1, y1, x2, y2), as a function of 0..1. */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): (t: number) => number {
  const curve = (a: number, b: number, s: number) => 3 * a * s * (1 - s) ** 2 + 3 * b * s * s * (1 - s) + s ** 3;
  return (t) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    // x(s) rises monotonically for 0 <= x1, x2 <= 1: bisect for the s at which x(s) = t.
    let lo = 0, hi = 1, s = t;
    for (let i = 0; i < 30; i++) {
      s = (lo + hi) / 2;
      if (curve(x1, x2, s) < t) lo = s;
      else hi = s;
    }
    return curve(y1, y2, s);
  };
}

export type InkKind = 'full' | 'quick';
