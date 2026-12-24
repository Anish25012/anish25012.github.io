import type { Mode } from '../hero/types';
import type { Tracks } from './tracks';

/**
 * Which recordings a move or a rest needs: the stage's plain sums (stage.ts), kept apart
 * from its videos. Stations: 0 is the opening, 1 to LAST the stops along the path.
 */

export type Theme = 'day' | 'night';
export type Pair = readonly [from: number, to: number];

export const LAST = 5;

/** Screens this wide or less, in their own pixels, are given the smaller recordings. */
export const SMALL_WIDTH = 1440;

/** The clip of a move. Only the opening has a look of its own before day or night is chosen (split). */
export function moveKey(look: Mode, theme: Theme, from: number, to: number): string {
  return look === 'split' && (from === 0 || to === 0) ? `split/m-${from}-${to}-${theme}` : `${theme}/m-${from}-${to}`;
}

/** What the clips between the opening and the first stop were called before every move was recorded. */
export function oldKey(look: Mode, theme: Theme, from: number, to: number): string | null {
  const kind = from === 0 && to === 1 ? 'to-1' : from === 1 && to === 0 ? 'back-1' : null;
  if (!kind) return null;
  return look === 'split' ? `split/${kind}-${theme}` : `${theme}/${kind}`;
}

/** The clip to play for a move, or null when it has not been recorded. */
export function clipFor(tracks: Tracks, look: Mode, theme: Theme, from: number, to: number): string | null {
  const key = moveKey(look, theme, from, to);
  return tracks.lengths?.[key] ? key : oldKey(look, theme, from, to);
}

/** How far into its clip a move is over (s): a half second at rest follows. */
export function landingOf(tracks: Tracks, key: string, to: number): number {
  return tracks.lengths?.[key]?.landS ?? (to === 0 ? tracks.closeS : tracks.moveS);
}

/** When a stop's content comes in, for comparing the three on film (?debug&bookat=). */
export type BookAt = 'appear' | 'flight' | 'land';

export function bookAtFrom(search: string): BookAt | null {
  const params = new URLSearchParams(search);
  const at = params.get('bookat');
  return params.has('debug') && (at === 'appear' || at === 'flight' || at === 'land') ? at : null;
}

/**
 * How far into its clip a move's arrival is told to the stops (s), so that the book comes
 * in. Between two stops as the camera arrives, while what flew along is still settling;
 * from the opening, and back to it, when the move is over. Never later than that.
 */
export function bookTime(tracks: Tracks, key: string, from: number, to: number, choice: BookAt | null = null): number {
  const land = landingOf(tracks, key, to);
  if (to === 0) return land;
  const at = choice ?? (from === 0 ? 'land' : 'flight');
  if (at === 'land') return land;
  const length = tracks.lengths?.[key];
  const flight = length?.flightS ?? land;
  return Math.min(land, at === 'appear' ? length?.appearS ?? flight : flight);
}

/** Whether what has been downloaded reaches from a clip's start to its end. */
export function reachesEnd(ranges: readonly (readonly [start: number, end: number])[], duration: number): boolean {
  return duration > 0 && ranges.some(([start, end]) => start <= 0.05 && end >= duration - 0.05);
}

/** A clip that is still arriving is started only if the rest would be here this much sooner than it is needed. */
export const ARRIVAL_MARGIN = 1.3;

/** How long a clip has to be watched arriving before its speed is believed (ms). */
export const ARRIVAL_WATCH_MS = 120;

/**
 * Whether a clip that is still arriving can be played to its end without stopping, by how
 * fast it is coming: `bufferedS` seconds of its `durationS` are here, and `grownS` of those
 * came in the last `overMs`. The speed is taken from what was seen to arrive, not from all
 * that is here: a part the browser had kept from an earlier visit is there in no time, and
 * says nothing of the line. (The browser's own word for this, canplaythrough, allows no
 * margin: at 10 Mbit/s a flight started on it ran 0.02 s ahead of its data at the end,
 * measured on the site. The fast middle of a flight is also its largest part, and arrives
 * slower than its beginning did.)
 */
export function arrivesInTime(bufferedS: number, durationS: number, grownS: number, overMs: number): boolean {
  if (!(durationS > 0) || !(bufferedS > 0)) return false;
  if (bufferedS >= durationS - 0.05) return true;
  if (!(grownS > 0) || !(overMs >= ARRIVAL_WATCH_MS)) return false;
  const rate = grownS / (overMs / 1000);
  return ((durationS - bufferedS) / rate) * ARRIVAL_MARGIN <= durationS;
}

/**
 * How long a playing clip has shown nothing new (ms), one page frame later. A frame that
 * itself took long counts for little: then it was the page that was held up, or out of
 * sight, not the clip.
 */
export function idleAfter(idle: number, frameMs: number, fresh: boolean): number {
  return fresh ? 0 : idle + Math.min(100, Math.max(0, frameMs));
}

/** Whether a stop has a recorded loop. (One without recorded moves has a still only.) */
export function hasLoop(tracks: Tracks, station: number): boolean {
  if (station === 1) return true;
  return Object.keys(tracks.lengths ?? {}).some((key) => {
    const ends = /\/m-(\d+)-(\d+)/.exec(key);
    return !!ends && (Number(ends[1]) === station || Number(ends[2]) === station);
  });
}

export interface Plan {
  /** Clips to have ready, in the order they are fetched. */
  clips: Pair[];
  /** Clips fetched once those, and the loops, are all here: the way one stop back. */
  then: Pair[];
  /** Clips that stay if they are here already, but are not fetched. */
  keep: Pair[];
  /** Stops whose loops are loaded, the one on show first. */
  loops: number[];
  /** Stops of which only the still is fetched. */
  stills: number[];
}

/**
 * What is held while at rest at a station: what is on show, what the next move on needs
 * (its clip and the loop it lands on), and then the clip of the way one stop back, fetched
 * once the rest is here (`then`). A slow connection (`slow`) is spared every clip and every
 * loop but the one on show: it has the next stop's still, to show at once. Without `extra`
 * (a phone) the way back is held at the first stop only, where it is small, as it always was.
 */
export function preloadPlan(station: number, slow: boolean, extra = true): Plan {
  const next = station < LAST ? [station + 1] : [];
  const here = station > 0 ? [station] : [];
  const first: Pair[] = station === 1 ? [[1, 0]] : [];
  const back: Pair[] = station > 0 ? [[station, station - 1]] : [];
  // Between the opening and the first stop both ways stay, for going to and fro.
  const keep: Pair[] = station === 0 ? [[1, 0]] : station === 1 ? [[0, 1]] : [];
  if (slow) return { clips: [], then: [], keep: [...keep, ...first], loops: here, stills: next };
  const onward = next.map((n): Pair => [station, n]);
  if (!extra) return { clips: [...onward, ...first], then: [], keep, loops: [...here, ...next], stills: [] };
  return { clips: onward, then: back, keep, loops: [...here, ...next], stills: [] };
}

/** Whether a loaded clip stays. On a slow connection one that is only kept, not planned, has to be here in full: a late one stops loading. */
export function staysLoaded(plan: { clips: readonly string[]; then?: readonly string[]; keep: readonly string[] }, key: string, whole: boolean, slow: boolean): boolean {
  return plan.clips.includes(key) || !!plan.then?.includes(key) || (plan.keep.includes(key) && (whole || !slow));
}

/** What the browser says of the connection (navigator.connection, where there is one). */
export interface Connection {
  saveData?: boolean;
  effectiveType?: string;
}

export function isSlow(connection: Connection | undefined): boolean {
  return !!connection && (connection.saveData === true || ['slow-2g', '2g', '3g'].includes(connection.effectiveType ?? ''));
}

/**
 * The folder the recordings come from: the smaller set for smaller screens and for slow
 * connections, where there is one. (Under half the bytes: it is there sooner. Stills and
 * films come from the same set, so a film taking over from its still changes nothing.)
 * Slow is what the browser calls slow (isSlow). Its figure for the speed in megabits
 * (connection.downlink) is not used: a browser just started, or one that has only seen
 * small downloads, reports a low figure on a fast line (1.6 here, measured), and would
 * get the softer set.
 */
export function folderFor(tracks: Tracks, width: number, ratio: number, connection?: Connection): string {
  return tracks.small === true && (width * ratio <= SMALL_WIDTH || isSlow(connection)) ? '/recorded/small' : '/recorded';
}
