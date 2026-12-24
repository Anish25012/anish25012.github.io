/** Where a stop's book stands in a recorded frame: x and y as fractions of the picture, whether it is ahead of the camera, and the open side of the path. */
export type Spot = [number, number, 0 | 1, 1 | -1];

/**
 * The cut's two halves in one recorded frame, in the recording's pixels: each half's
 * shift (x, y, depth) and opacity, then the shake of both.
 */
export type HalfFrame = [number, number, number, number, number, number, number, number, number, number];

/** A recorded move: the cut line (two far points on it) and the halves, frame by frame, until they have gone. */
export interface MoveTrack {
  line: [number, number, number, number];
  frames: HalfFrame[];
}

/** A recorded move's timings: seconds into its clip. */
export interface MoveLength {
  frames: number;
  /** Everything is over: the camera at rest, what flew along gone, the lantern lit. A half second at rest follows. */
  landS: number;
  /** The camera arrives. */
  flightS?: number;
  /** The live site brings in the stop's content (null on the way to the opening, which has none). */
  appearS?: number | null;
}

/** Written by scripts/record/record.mjs next to the clips. */
export interface Tracks {
  width: number;
  height: number;
  fps: number;
  /** For clips not in `lengths`. From the opening to the first stop: the move is over this long in (s); a half second at rest follows. */
  moveS: number;
  /** The way back from there: the halves are home this long in (s). */
  closeS: number;
  /** The cut's perspective (px) and its vanishing point, as fractions of the picture. */
  perspective: number;
  origin: [number, number];
  moves: Record<string, MoveTrack>;
  clips: Record<string, { anchor?: Spot }>;
  /** Every recorded move by its clip (plan.ts, moveKey). */
  lengths?: Record<string, MoveLength>;
  /**
   * There is a smaller set of the same recordings too (plan.ts, folderFor). It shares these
   * tracks: their pixels are measured against `width` and `height` above, never against
   * the size of the video file, so they place the same points on screen for either set.
   */
  small?: boolean;
}

/** The halves at `seconds` into a move's clip, between its frames; null once they have gone. */
export function halvesAt(track: MoveTrack, fps: number, seconds: number): HalfFrame | null {
  const at = Math.max(0, seconds * fps);
  const i = Math.floor(at);
  const a = track.frames[i];
  const b = track.frames[i + 1];
  if (!a) return null;
  if (!b) return a;
  const k = at - i;
  return a.map((v, n) => v + (b[n] - v) * k) as HalfFrame;
}

/** How a w x h picture is shown to cover a vw x vh screen (centred, cropped): its scale and where its corner lies. */
export function coverBox(w: number, h: number, vw: number, vh: number): { k: number; x: number; y: number } {
  const k = Math.max(vw / w, vh / h);
  return { k, x: (vw - w * k) / 2, y: (vh - h * k) / 2 };
}

/** A point of such a picture, given as fractions of it, in screen pixels. */
export function cover(w: number, h: number, vw: number, vh: number, nx: number, ny: number): { x: number; y: number } {
  const box = coverBox(w, h, vw, vh);
  return { x: nx * w * box.k + box.x, y: ny * h * box.k + box.y };
}

/**
 * Where a half's own layer goes on screen for a recorded frame: `transform: matrix(s, 0, 0, s, x, y)`
 * on a layer whose top left corner is at (left, top), so the live text on it moves exactly
 * as the picture of that half does in the clip (its slide, its drift into depth, the shake).
 */
export function halfMatrix(tracks: Tracks, vw: number, vh: number, frame: HalfFrame, half: 0 | 1, left: number, top: number): { s: number; x: number; y: number; opacity: number } {
  const box = coverBox(tracks.width, tracks.height, vw, vh);
  const [tx, ty, tz, opacity] = frame.slice(half * 4, half * 4 + 4);
  const s = tracks.perspective / (tracks.perspective - tz);
  const ox = tracks.origin[0] * tracks.width * box.k + box.x;
  const oy = tracks.origin[1] * tracks.height * box.k + box.y;
  return {
    s,
    x: (1 - s) * (ox - left) + s * box.k * (tx + frame[8]),
    y: (1 - s) * (oy - top) + s * box.k * (ty + frame[9]),
    opacity,
  };
}
