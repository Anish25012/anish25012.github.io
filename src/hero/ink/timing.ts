/**
 * The ink animation's timeline, in ms after its start. The engine draws the canvas side
 * by it (in the worker); sequence.ts times the page's side (the hand-over to the real
 * text, the seal, the tagline) by it, from the same start. The seal is stamped once the
 * name has settled into type (handOver + its 650 ms settle, sequence.ts); settle waits
 * for both.
 */
export const FULL = {
  drop: 0,
  splash: 600,
  sweep: [620, 1120] as const,
  name: [1100, 2450] as const,
  kana: [2150, 2750] as const,
  dry: [2700, 3100] as const,
  sheen: [2700, 3150] as const,
  seal: 3550,
  handOver: 3200,
  tagline: 3250,
  settle: 3900,
};

/** The quick version (return visits, and back at the hero): one sweep reveals the name. */
export const QUICK = {
  sweep: [0, 450] as const,
  dry: [300, 600] as const,
  sheen: [450, 800] as const,
  seal: 1200,
  handOver: 850,
  tagline: 850,
  settle: 1550,
};

export type InkKind = 'full' | 'quick';
