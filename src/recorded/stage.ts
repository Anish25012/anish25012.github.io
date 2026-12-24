import type { Vector3 } from 'three';
import { inkSettled, nameReady } from '../hero/ink/settled';
import { seamFor, type Mode } from '../hero/types';
import { mountStops, type Stops, type StopsWorld, type Travel } from '../journey/stops';
import { on } from '../site/events';
import { visibleTheme } from '../site/theme';
import { createCut, type Cut } from '../world/cut';
import { createSlices } from './slices';
import { mountRecordedEggs } from './eggs';
import { arrivesInTime, bookAtFrom, bookTime, clipFor, folderFor, hasLoop, idleAfter, isSlow, landingOf, preloadPlan, reachesEnd, staysLoaded, type Connection, type Theme } from './plan';
import { cover, halvesAt, type MoveTrack, type Tracks } from './tracks';

/**
 * Recorded mode: the stage for built-in graphics that cannot draw the live 3D smoothly.
 *
 * The same scenes, camera moves and timing as the live stage (src/world/stage.ts), played
 * back from recordings of the page (scripts/record/record.mjs), which the graphics card
 * decodes as video. Nothing is drawn with WebGL. The recordings are of the scene as
 * built-in graphics draw it live (the lighter version), made on a strong graphics card at
 * one and a half times the size and scaled down: its look, sharper, at a steady pace.
 *
 * The rule: the computer plays ONE thing at a time.
 *   at rest   one loop: the opening (day, night, or the first visit's split), or a stop;
 *   a move    one clip, start to finish: between the opening and a stop, the cut (its
 *             slash, glow, ring and petals, and the opening's two halves), the flight and
 *             the arrival, or the way back; between two stops, the flight. Every other
 *             video is paused. The only live parts are the opening's text, as two small
 *             layers that ride on the recorded halves (slices.ts), and the bar.
 * A clip is never sped up, skipped or cut short to catch up: everything that goes with it
 * (the text, the stop's book appearing) is timed from the frame the clip is showing, so
 * if the computer falls behind, it all runs a little late together.
 *
 * Every stop has a loop, and every pair of stations a clip each way (plan.ts names them).
 * What the next move on needs is loaded ahead: its clip and the loop it lands on; and once
 * that is here, the clip of the way one stop back. On a slow connection, just the next
 * stop's still. Any other move is a jump: its clip is fetched when the pointer or the
 * keyboard comes onto its name (aim), or at the latest when it is asked for. A move whose
 * clip is not ready waits for it (CLIP_GRACE_MS) on the scene as it is, which goes on
 * moving, while the page answers at once (the bar marks the new stop and the old stop's
 * content leaves: stops.ts). A clip plays as soon as enough of it is here to reach its end
 * without stopping (loaded), and while one that is still arriving plays, nothing else is
 * fetched. If the clip is not there in time, the
 * stop's still dissolves in and its loop takes over once it can play. From and to the
 * opening the page's own cut (src/world/cut.ts) stands in instead. A clip that stops for
 * want of data part of the way (STALL_MS) gives way to the still in the same manner: the
 * stop's book always appears.
 */

type State = 'hero' | 'opening' | 'world' | 'closing';

/** As the live stage: the halves slide home over this long (ms). */
const CLOSE_MS = 900;
const FADE_MS = 560;
/**
 * The very first move waits this long at most (ms) for its clip, which starts to load once
 * the name's ink show is over. After that the page's own cut stands in over the stop's
 * still, as for every later move: nobody is kept waiting on a download.
 */
const WAIT_MAX = 3000;
/** Between two stops when the flight's clip is not to be had: the dissolve to the still (ms, recorded.css). */
const CROSS_MS = 700;
/** As the live world: day or night sweeps across over this long (ms). */
const SWEEP_MS = 1400;
/** A clip takes this long to appear over the paused picture it starts from (ms, recorded.css);
 *  it starts to play once it is there. */
const JOIN_MS = 60;
/** The opening's loop waits this long at most (ms) for the first stop's book to be drawn. */
const PREPARE_MAX = 1500;
/** A move whose clip is not ready waits this long for it at most, on the scene as it is, which goes on moving (ms). */
const CLIP_GRACE_MS = 1500;
/** The same on a slow connection, and for a first move that has already been held for its clip (WAIT_MAX): the still is not kept back for long. */
const SHORT_GRACE_MS = 600;
/**
 * What stands in for a clip needs the destination's still. On a connection too slow to
 * have brought even that, the picture stays as it is this much longer at most, sooner
 * than show a grove with nothing in it.
 */
const STILL_MAX = 3000;
/** How long the pointer has to stay on a link to a stop before that move's clip is fetched (ms): two or three frames, so that one only passing over the names fetches nothing. */
const AIM_MS = 40;
/** A clip on show that has had no new frame for this long has run out of data (ms). */
const STALL_MS = 600;
/** A loop taking over from a clip is given this long at most to show its first frame (ms). */
const HAND_MS = 600;
/** Without a clip to time it, a stop's content appears this far through its move (as in stops.ts). */
const APPEAR_AT = 0.62;

export interface RecordedOptions {
  root: HTMLElement;
  mode: () => Mode;
  /** Where the day/night seam is now, 0..1 of the width (night is to its right). */
  seam: () => number;
  ink?: { finish(): void; hide(): void; replay(): void };
}

function video(src: string | null, loop: boolean, poster?: string): HTMLVideoElement {
  const v = document.createElement('video');
  v.muted = true;
  v.playsInline = true;
  v.loop = loop;
  v.preload = 'auto';
  v.disablePictureInPicture = true;
  v.setAttribute('aria-hidden', 'true');
  v.tabIndex = -1;
  if (poster) v.poster = poster;
  if (src) v.src = src;
  return v;
}

/** Lets a video go: what it had loaded, and its decoder. */
function letGo(v: HTMLVideoElement) {
  v.pause();
  v.removeAttribute('src');
  v.load();
  v.remove();
}

/** A stop at rest in one theme: its loop, with the stop's still as its poster until it first plays. */
interface Place {
  theme: Theme;
  n: number;
  loop: HTMLVideoElement;
  /** It has a recording to play (else its still is all there is). */
  film: boolean;
  /** It has been on show with its own picture: what comes next may be loaded. */
  settled: boolean;
}

/** The clip of a move. */
interface Clip {
  key: string;
  v: HTMLVideoElement;
  /** The browser has said that it can play to its end without stopping for data. */
  whole: boolean;
  /** Loaded, its decoder run once, and waiting on its first frame. */
  primed: boolean;
  /** On its way to being primed. */
  priming: boolean;
  /** When it was first seen to hold anything (ms; 0: not yet), and how much (s): how fast it arrives is reckoned from there. */
  seenAt: number;
  seenS: number;
}

/** A move waiting for its clip (see travel). */
interface Waiting {
  key: string | null;
  from: number;
  to: number;
  since: number;
  /** How long it waits for its clip at most (ms). */
  grace: number;
  /** Its clip and its still have not been asked for yet: a flight that is still arriving is playing (travel). */
  unasked: boolean;
}

/** The move being played. */
interface Move {
  clip: Clip;
  from: number;
  to: number;
  track: MoveTrack | null;
  /** The stops are told of the arrival, and the book comes in, this far into the clip (s)... */
  bookAt: number;
  told: boolean;
  /** ...and the move itself is over this far into it (s): the same moment, or later. */
  landAt: number;
  landed: boolean;
  handing: boolean;
  /** The clip is on show and has been told to play. */
  begun: boolean;
  /** How long it has shown nothing new (ms), and whether it has since the page's last frame. */
  idle: number;
  fresh: boolean;
  /** The latest frame the screen was given: its time in the clip, and when (ms). */
  media: number;
  shownAt: number;
  /** Debug: frames given to the screen, and frames the clip had to leave out. */
  frames: number;
  missed: number;
  /** Frames of the clip that the browser did not hand on to be shown, between the first frame heard of and the last (a lower bound: the film is the proof). */
  unshown: number;
  /** The clip's frame at the first one heard of (0 when none went by unheard). */
  first: number;
  /** The browser's count of frames shown, at the last one heard of. */
  presented: number;
  /** With ?debug: where frames were not shown (the clip's time in ms, how many). */
  gaps: [number, number][];
  asked: number;
  firstAt: number;
  /** Whether the browser reports each frame it shows (else the clip's own clock is read). */
  byFrame: boolean;
}

export async function runRecorded(options: RecordedOptions): Promise<void> {
  const { root, ink } = options;
  const html = document.documentElement;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const phone = window.matchMedia('(max-width: 700px), (pointer: coarse)');
  const stageEl = root.querySelector<HTMLElement>('.hero__stage')!;
  const stills = root.querySelector<HTMLElement>('.hero__fallback')!;
  const tracks: Tracks = await fetch('/recorded/tracks.json').then((r) => r.json());
  /** Chosen once: a window made larger or smaller later keeps the set it has. */
  const connection = () => (navigator as Navigator & { connection?: Connection }).connection;
  const BASE = folderFor(tracks, innerWidth, devicePixelRatio || 1, connection());
  const film = (key: string) => `${BASE}/${key}.mp4`;
  const still = (key: string) => `${BASE}/${key}.webp`;
  /** Loading ahead is kept to a minimum. (With reduced motion no clip is ever played.) */
  const sparing = () => motion.matches || isSlow(connection());
  /** The way one stop back, and a jump's clip at the first sign of it, are loaded ahead as well: not on a slow connection or with data saver (sparing), and not on a phone. */
  const generous = () => !sparing() && !phone.matches;
  // As the live version: nothing is downloaded before the name's fonts are in, and on a
  // first visit the picture starts moving once the name's ink show is over.
  await nameReady();
  // (The wash over the grove is part of the recordings.)
  html.dataset.recorded = '';
  // (The header out of sight stays drawn in this mode, recorded.css: out of reach of the
  // keyboard through inert, from here on by stops.ts.)
  const siteHeader = document.querySelector<HTMLElement>('.site-header');
  if (siteHeader) siteHeader.inert = siteHeader.hasAttribute('data-hidden');
  let inkOver = false;
  /** What the first move needs has been made ready (see the start, at the foot of this file). */
  let prepared = false;
  const theme = (): Theme => visibleTheme(options.mode());
  const debug = new URLSearchParams(location.search).has('debug');
  const bookChoice = bookAtFrom(location.search);
  /** Debug: what each move's clip did (see scripts/perf/film.mjs). */
  const log: object[] = [];
  if (debug) {
    Object.assign(window, {
      recordedMoves: log,
      stageReady: () => isReady(),
      // (For the tests: where the stage is and what it holds; `ready` are the clips that could play now.)
      recordedState: () => ({
        station: state === 'hero' ? 0 : station,
        state,
        loops: [...places].filter(([, p]) => p.film).map(([key]) => key),
        clips: [...clips.keys()],
        ready: [...clips.values()].filter(usable).map((c) => c.key),
      }),
      // (For the tests: has the clip of a move that is not loaded ahead ready to play. Resolves once it is.)
      recordedPrepare: (from: number, to: number) => new Promise<void>((resolve, reject) => {
        const key = keyFor(from, to);
        if (!key) return reject(new Error(`No clip from ${from} to ${to}.`));
        pinned.add(key);
        const look = window.setInterval(() => {
          const c = clip(key);
          if (c.v.error) reject(new Error(`${key} cannot be played.`));
          else if (startable(c, to)) resolve();
          else return quiet(() => prime(c));
          window.clearInterval(look);
        }, 50);
      }),
    });
  }

  let state: State = 'hero';
  /** The station the grove shows (1..5): the one being left until a flight between two has landed. */
  let station = 1;
  /** The visitor has been away from the opening: from then on no move waits longer than its grace (CLIP_GRACE_MS). */
  let moved = false;
  /** The theme the grove is showing. */
  let shown: Theme = theme();
  let move: Move | null = null;
  /** The stops are told that a move has landed through this (see StopsHost.arrival). */
  let landed: (() => void) | null = null;
  let pending: number[] = [];
  const later = (ms: number, fn: () => void) => { pending.push(window.setTimeout(fn, ms)); };
  const clearLater = () => { pending.forEach(clearTimeout); pending = []; };

  // During a move the clip is the only thing running. Every animation that was (the
  // scroll hint, a waiting book's arrow light) is held and carries on at landing, and
  // the page's chores (tidying the stop just left, preparing the next) wait their turn.
  let held: Animation[] = [];
  const holdAnimations = () => {
    freeAnimations();
    if (typeof document.getAnimations !== 'function') return;
    // (Not transitions: the bar and the header slide as part of the move itself.)
    held = document.getAnimations().filter((a) => a.playState === 'running' && !('transitionProperty' in a));
    for (const a of held) a.pause();
  };
  const freeAnimations = () => {
    for (const a of held) if (a.playState === 'paused') a.play();
    held = [];
  };
  let chores: (() => void)[] = [];
  let waiting: Waiting | null = null;
  const busy = () => !!move || !!waiting;
  /** Runs a chore now, or once no move is playing or about to. */
  const quiet = (chore: () => void) => { if (busy()) chores.push(chore); else chore(); };
  const runChores = () => {
    if (busy() || !chores.length) return;
    const now = chores;
    chores = [];
    now.forEach((fn) => fn());
  };

  // ---- the opening: one loop for the look on show ----------------------------------------

  const heroes: Partial<Record<Mode, HTMLVideoElement>> = {};
  let look: Mode = options.mode();
  /** The newest layer goes on top (a video is never moved in the page: that would stop it). */
  let top = 1;
  const atHero = () => state === 'hero';
  function hero(l: Mode): HTMLVideoElement {
    let v = heroes[l];
    if (v) return v;
    v = heroes[l] = video(film(`${l}/hero`), true);
    v.className = `recorded__hero recorded__hero--${l}`;
    stills.append(v);
    return v;
  }
  /** The first visit's split opening is let go once day or night is chosen: nothing on the page goes back to it. */
  function dropSplit() {
    if (!heroes.split || options.mode() === 'split') return;
    letGo(heroes.split);
    delete heroes.split;
  }
  /** Away from the opening: its loops wait on their first frame, for the way back. */
  const restHeroes = () => { dropSplit(); for (const v of Object.values(heroes)) { v.pause(); if (v.currentTime) v.currentTime = 0; } };
  /** Puts the opening's loop for `l` on show: at once if it is ready (day or night then sweep in with the seam), else faded in once it plays. */
  function showHero(l: Mode, sweep = false) {
    look = l;
    const v = hero(l);
    v.style.zIndex = String(++top);
    const others = () => {
      if (look !== l) return;
      delete v.dataset.sweep;
      for (const [k, o] of Object.entries(heroes)) if (k !== look) { o.pause(); delete o.dataset.on; }
      dropSplit();
    };
    const up = () => {
      if (look !== l) return;
      // (Day and night sweep in behind the seam, as the stills do: recorded.css.)
      if (sweep && l !== 'split') { v.dataset.sweep = ''; v.dataset.on = 'now'; } else v.dataset.on = '';
      root.dataset.ready = '';
      window.setTimeout(others, sweep ? SWEEP_MS + 100 : 950);
    };
    if (v.dataset.on !== undefined) return up();
    if (!v.paused && v.readyState >= 3) return up();
    v.addEventListener('playing', up, { once: true });
    // Not here yet (day or night chosen before its loop was fetched): the look left behind
    // fades away over the stills, which sweep to the new look meanwhile (hero.css). Left on
    // show it would stay under the new look's text until this loop could play: for good,
    // if it never can.
    for (const [k, o] of Object.entries(heroes)) {
      if (k === l || o.dataset.on === undefined) continue;
      delete o.dataset.on;
      delete o.dataset.sweep;
      window.setTimeout(() => { if (look !== k && o.dataset.on === undefined) o.pause(); }, 950);
    }
    if (inkOver && prepared && atHero()) void v.play().catch(() => undefined);
  }
  const heroPlay = (play: boolean) => {
    const v = heroes[look];
    if (!v) return;
    if (play && inkOver && prepared) void v.play().catch(() => undefined);
    else if (!play) v.pause();
  };
  /** The opening in the look now chosen, for coming back to: its loop on its first frame, or the still until that can play. */
  function faceHero() {
    look = options.mode();
    const v = hero(look);
    v.style.zIndex = String(++top);
    delete v.dataset.sweep;
    for (const [k, o] of Object.entries(heroes)) if (k !== look) { o.pause(); delete o.dataset.on; }
    dropSplit();
    if (v.readyState >= 2) { v.dataset.on = 'now'; return; }
    delete v.dataset.on;
    v.addEventListener('playing', () => { if (heroes[look] === v && v.dataset.on === undefined) v.dataset.on = ''; }, { once: true });
  }

  // ---- the grove at rest: per theme, a loop for each stop that is on show or next ---------

  const worldEl = document.createElement('div');
  worldEl.className = 'recorded__world';
  worldEl.setAttribute('aria-hidden', 'true');
  stageEl.append(worldEl);
  const movesEl = document.createElement('div');
  movesEl.className = 'recorded__moves';
  worldEl.append(movesEl);
  const sets: Partial<Record<Theme, HTMLElement>> = {};
  function set(t: Theme): HTMLElement {
    let el = sets[t];
    if (el) return el;
    el = sets[t] = document.createElement('div');
    el.className = `recorded__set recorded__set--${t}`;
    // Night lies over day, shown to the right of the grove's own seam (recorded.css).
    if (t === 'night') movesEl.before(el);
    else worldEl.prepend(el);
    return el;
  }

  const places = new Map<string, Place>();
  /** On show, at rest. */
  const onShow = (p: Place) => state === 'world' && !move && station === p.n && shown === p.theme;
  function place(t: Theme, n: number): Place {
    const key = `${t}/stop-${n}`;
    const had = places.get(key);
    if (had) return had;
    const filmed = hasLoop(tracks, n);
    const loop = video(filmed ? film(key) : null, true, still(key));
    loop.dataset.off = '';
    const made: Place = { theme: t, n, loop, film: filmed, settled: false };
    places.set(key, made);
    // Its first frame is drawn once, in a quiet moment, and the still that stood in for it
    // is let go. Otherwise that still is decoded (40 ms on built-in graphics) at the very
    // moment a move to it starts or lands.
    loop.addEventListener('canplaythrough', () => quiet(() => {
      const own = () => loop.removeAttribute('poster');
      if (!loop.paused || places.get(key) !== made) return own();
      void loop.play().then(() => {
        // (Asked for while this was going on: it plays on.)
        if (onShow(made)) return;
        if (!(move?.handing && move.to === n)) { loop.pause(); loop.currentTime = 0; }
        own();
      }).catch(() => undefined);
    }), { once: true });
    loop.addEventListener('error', () => { if (onShow(made)) wake(); });
    set(t).append(loop);
    return made;
  }

  /** Stops' stills fetched by themselves. (The same files as the loops' posters, so each is downloaded once.) */
  const pictures = new Map<string, HTMLImageElement>();
  function picture(t: Theme, n: number): HTMLImageElement {
    const key = `${t}/stop-${n}`;
    let img = pictures.get(key);
    if (!img) {
      pictures.set(key, img = new Image());
      img.decoding = 'async';
      img.src = still(key);
    }
    return img;
  }
  /** Resolves once a stop has something to show: a frame of its loop, or its still (or neither can be had). */
  const drawable = (p: Place): Promise<void> => {
    if (p.film && p.loop.readyState >= 2) return Promise.resolve();
    const still = picture(p.theme, p.n).decode().then(() => true, () => false);
    if (!p.film || p.loop.error) return still.then(() => undefined);
    // Or a frame of its loop: should the still's request hang or fail, or the loop only be
    // finding its place again (a seek leaves it without a frame for a moment).
    const frame = new Promise<void>((done) => {
      const names = ['loadeddata', 'canplay', 'seeked', 'error'] as const;
      const heard = () => {
        if (p.loop.readyState < 2 && !p.loop.error) return;
        for (const name of names) p.loop.removeEventListener(name, heard);
        done();
      };
      for (const name of names) p.loop.addEventListener(name, heard);
    });
    return Promise.race([still.then((ok) => (ok ? undefined : frame)), frame]);
  };
  /** Whether a stop has something to show this very instant. */
  const hasPicture = (t: Theme, n: number): boolean => {
    const p = places.get(`${t}/stop-${n}`);
    if (p?.film && p.loop.readyState >= 2) return true;
    const img = pictures.get(`${t}/stop-${n}`);
    return !!img && img.complete && img.naturalWidth > 0;
  };

  /** The grove's own seam: night shows to its right. It sweeps across like the live world's. */
  let worldSeam = seamFor(shown);
  let sweep: { from: number; to: number; start: number } | null = null;
  /** A sweep that waits for the other theme to have something to show. */
  let turning: object | null = null;
  const setWorldSeam = (value: number) => { worldSeam = value; worldEl.style.setProperty('--world-seam', value.toFixed(4)); };
  setWorldSeam(worldSeam);
  /** Once a sweep is over, the theme left behind stops playing. */
  const settle = () => {
    for (const t of ['day', 'night'] as const) {
      const el = sets[t];
      if (!el || t === shown) continue;
      el.dataset.out = '';
      for (const p of places.values()) if (p.theme === t) p.loop.pause();
    }
  };
  /** The theme now chosen fills the grove at once. */
  const toSeam = () => { sweep = turning = null; setWorldSeam(seamFor(shown)); settle(); };

  /**
   * Puts stop `n` alone on show in the grove, in every theme that has it. (While day or
   * night sweeps in, the theme on its way out keeps what it shows: the sweep covers it.)
   */
  function reveal(n: number) {
    place(shown, n);
    for (const p of places.values()) {
      if (p.theme !== shown && (sweep || turning)) continue;
      delete p.loop.dataset.fade;
      p.loop.toggleAttribute('data-off', p.n !== n);
      if (p.n !== n) p.loop.pause();
    }
  }

  /** A clip that has landed (or was stopped) and stays on its frame until what follows it can be shown. */
  let resting: Clip | null = null;
  /** A stop is being faded in (or its still is awaited for that): what it comes in over is still on show, though `station` has moved on. */
  let fading = false;
  /** The stop the dissolve in progress (or awaited) brings in. */
  let fadingTo = -1;
  /** Counts the calm fades: a veil is lifted only by the move that lowered it. */
  let veil = 0;
  const dropResting = () => { if (resting) rewind(resting); };

  /** At rest at a stop: its loop starts, and once its first frame is there whatever stood in for it goes, and what comes next is loaded. */
  function wake() {
    if (state !== 'world' || move) return;
    const p = place(shown, station);
    const there = () => {
      p.settled = true;
      // (Fading in: this is a call left over from an earlier visit. The dissolve wakes the stop itself.)
      if (!onShow(p) || fading) return;
      dropResting();
      prepareNext();
    };
    if (!p.film || p.loop.error) { void drawable(p).then(there); return; }
    void p.loop.play().catch(() => undefined);
    if (p.settled && !resting) there();
    else if ('requestVideoFrameCallback' in p.loop) p.loop.requestVideoFrameCallback(there);
    else (p.loop as HTMLVideoElement).addEventListener('playing', there, { once: true });
  }

  // ---- the clips of the moves --------------------------------------------------------------

  const clips = new Map<string, Clip>();
  const keyFor = (from: number, to: number) => clipFor(tracks, options.mode(), theme(), from, to);
  function clip(key: string): Clip {
    let c = clips.get(key);
    if (c) return c;
    const v = video(film(key), false);
    v.className = 'recorded__move';
    v.dataset.off = '';
    movesEl.append(v);
    c = { key, v, whole: false, primed: false, priming: false, seenAt: 0, seenS: 0 };
    clips.set(key, c);
    const made = c;
    let queued = false;
    // (Not while a move plays, unless this is the clip that is waited for: see loop.)
    const ready = () => {
      if (made.primed || made.priming || clips.get(key) !== made) return;
      // (During a flight nothing else is decoded: the loop primes it once that has landed.)
      if (waiting?.key === key) { if (!inFlight()) prime(made); return; }
      if (queued) return;
      queued = true;
      quiet(() => { queued = false; prime(made); });
    };
    v.addEventListener('canplaythrough', () => { made.whole = true; ready(); }, { once: true });
    // (The browser's word may come before there is enough of it by this page's sum: asked again as more arrives.)
    v.addEventListener('progress', ready);
    v.addEventListener('suspend', ready);
    return c;
  }
  const rangesOf = (v: HTMLVideoElement) => Array.from({ length: v.buffered.length }, (_, i) => [v.buffered.start(i), v.buffered.end(i)] as const);
  /** All of a video is here, or the browser has stopped fetching it with enough to go on. */
  const arrived = (v: HTMLVideoElement) => reachesEnd(rangesOf(v), v.duration) || (v.networkState === HTMLMediaElement.NETWORK_IDLE && v.readyState >= 3);
  /** All of a clip is here. */
  const full = ({ v }: Clip) => reachesEnd(rangesOf(v), v.duration);
  /**
   * Enough of it is here to play it to its end without stopping: all of it, or the browser
   * says so (canplaythrough: at the speed it is arriving, the rest will be here before it
   * is needed) and so does this page's own sum, which leaves a margin (plan.ts). Its first
   * part alone would do to start it, and stop it in mid-air.
   */
  const loaded = (c: Clip) => {
    if (full(c)) return true;
    const { buffered } = c.v;
    const here = buffered.length ? buffered.end(buffered.length - 1) : 0;
    const now = performance.now();
    // (What is there at the first look may be a part the browser had kept, there in no time:
    // the speed is reckoned from what comes after it.)
    if (!c.seenAt && here > 0) { c.seenAt = now; c.seenS = here; }
    if (!c.whole && c.v.readyState !== 4) return false;
    // (The browser has stopped fetching it of its own accord, to go on when it plays: its word is all there is to go by.)
    if (c.v.networkState === HTMLMediaElement.NETWORK_IDLE) return true;
    return !!c.seenAt && arrivesInTime(here, c.v.duration, here - c.seenS, now - c.seenAt);
  };
  /** Runs the clip's decoder once, out of sight, and leaves it on its first frame: the move then starts on the instant. */
  function prime(c: Clip) {
    if (!loaded(c) || c.primed || c.priming || move?.clip === c || clips.get(c.key) !== c) return;
    c.priming = true;
    void c.v.play().then(() => {
      if (move?.clip === c) c.priming = false;
      else rewind(c);
    }).catch(() => {
      // (Refused: in a tab out of sight, say. Tried again while a move waits for it, and when
      // the page is back in sight.)
      window.setTimeout(() => { c.priming = false; }, 100);
    });
  }
  /** Back on its first frame, out of sight, ready for the next time. */
  function rewind(c: Clip) {
    if (resting === c) resting = null;
    c.v.pause();
    c.v.dataset.off = '';
    delete c.v.dataset.leave;
    c.primed = false;
    c.priming = true;
    c.v.addEventListener('seeked', () => { c.primed = true; c.priming = false; }, { once: true });
    c.v.currentTime = 0;
  }
  const usable = (c: Clip | undefined): c is Clip => !!c && c.primed && loaded(c) && c.v.readyState >= 3 && !c.v.error;
  /** What `station` holds at rest, with clips by name. */
  const planFor = (at: number) => {
    const plan = preloadPlan(at, sparing(), generous());
    const names = (pairs: typeof plan.clips) => pairs.map(([from, to]) => keyFor(from, to)).filter((key) => key !== null);
    return { ...plan, clips: names(plan.clips), then: names(plan.then), keep: names(plan.keep) };
  };
  /** Clips kept though the plan does not hold them: the one aimed at (aim), and in debug those a test asked for (recordedPrepare). */
  const pinned = new Set<string>();
  /** Clips that are not wanted at `at` are let go (one still loading stops loading). */
  function keepClips(at: number) {
    const plan = planFor(at);
    for (const [key, c] of clips) {
      if (staysLoaded(plan, key, loaded(c), sparing()) || move?.clip === c || resting === c || pinned.has(key)) continue;
      letGo(c.v);
      clips.delete(key);
    }
  }
  /** Loops and stills likewise. The other theme's recording of the stop on show stays, for changing back. */
  function keepPlaces(at: number) {
    if (fading) return; // (once it is over the stop is woken, and that tidies up)
    const plan = planFor(at);
    for (const [key, p] of places) {
      if (p.theme !== shown && (sweep || turning)) continue; // (still on show, on its side of the seam)
      if (p.theme === shown ? plan.loops.includes(p.n) : p.n === (at || 1)) continue;
      letGo(p.loop);
      places.delete(key);
    }
    for (const key of pictures.keys()) if (!plan.stills.some((n) => key === `${shown}/stop-${n}`)) pictures.delete(key);
  }
  /**
   * Lets go of what is behind, and fetches what the next move from here needs: at a stop,
   * once its own loop is playing. `drawn` is told once the first stop's book has been drawn
   * (from the opening only).
   */
  function prepareNext(drawn?: () => void) {
    if (waiting || (state !== 'hero' && state !== 'world')) return drawn?.();
    const at = state === 'hero' ? 0 : station;
    const plan = planFor(at);
    if (!move) { keepClips(at); keepPlaces(at); }
    if (at && !place(shown, at).settled) return drawn?.();
    for (const key of plan.clips) clip(key);
    for (const n of plan.loops) place(shown, n);
    for (const n of plan.stills) picture(shown, n);
    fetchMore(at);
    if (at === 0) {
      if (plan.loops.length) reveal(1);
      const track = plan.clips.length ? tracks.moves[plan.clips[0]] : null;
      if (track && !move) { slices.prepare(track); slices.rest(); }
      // The first stop stays laid out and ready, so the move to it changes nothing else.
      if (!busy()) return stops.warm(true, drawn);
    } else if (at === 1 && !sparing()) {
      hero(options.mode());
    }
    drawn?.();
  }

  /**
   * What is fetched once all that the next move needs is here (that comes first, and has
   * the line to itself until it is): the jump to the stop whose name the pointer or the
   * keyboard has been resting on since before the page came here, and then the way one stop
   * back (the plan's `then`). Not on a slow connection, with data saver or on a phone.
   */
  const watched = new WeakSet<HTMLVideoElement>();
  let moreQueued = false;
  /** Asks again, at whichever station the page is at by then, as more of a video arrives. */
  function watch(v: HTMLVideoElement) {
    if (watched.has(v)) return;
    watched.add(v);
    const again = () => {
      if (moreQueued) return;
      moreQueued = true;
      quiet(() => { moreQueued = false; fetchMore(state === 'hero' ? 0 : station); });
    };
    // (At each sign of it: a file that arrives at once is all here before the video says what it holds.)
    for (const name of ['progress', 'suspend', 'error', 'loadeddata', 'canplaythrough'] as const) v.addEventListener(name, again);
  }
  function fetchMore(at: number) {
    if (busy() || !generous() || (state !== 'hero' && state !== 'world') || (state === 'hero' ? 0 : station) !== at) return;
    if (at && !places.get(`${shown}/stop-${at}`)?.settled) return;
    const plan = planFor(at);
    const coming: HTMLVideoElement[] = [];
    // (One of them not asked for yet: prepareNext has not been here. It asks, and comes back.)
    for (const key of plan.clips) {
      const c = clips.get(key);
      if (!c) return;
      if (!c.v.error && !arrived(c.v)) coming.push(c.v);
    }
    for (const n of plan.loops) {
      const p = places.get(`${shown}/stop-${n}`);
      if (!p) return;
      if (p.film && !p.loop.error && !arrived(p.loop)) coming.push(p.loop);
    }
    if (coming.length) return coming.forEach(watch);
    // The jump pointed at comes before the way back: it is the likelier of the two.
    const target = wanted();
    if (target !== null) aim(target);
    const jump = aimed ? clips.get(aimed) : undefined;
    if (jump && !jump.v.error && !arrived(jump.v)) return watch(jump.v);
    for (const key of plan.then) clip(key);
  }

  /**
   * A move has been asked for and its clip is not here: whatever else is still on its way
   * and is no part of this move is let go, so that the clip has the line to itself. (What
   * the stop it lands on needs is fetched anew once it is there.)
   */
  function makeWay(key: string | null, to: number) {
    for (const [k, c] of clips) {
      if (k === key || move?.clip === c || resting === c || c.v.error || full(c)) continue;
      letGo(c.v);
      clips.delete(k);
      if (aimed === k) { pinned.delete(k); aimed = null; }
    }
    for (const [k, p] of places) {
      if (p.n === to || p.n === station || !p.film || p.loop.error || arrived(p.loop)) continue;
      if (p.theme !== shown || !('off' in p.loop.dataset) || !p.loop.paused) continue; // (on show, or the other theme's)
      letGo(p.loop);
      places.delete(k);
    }
  }

  const slices = createSlices(root, tracks);

  /** Counts what was asked to be shown: a still that arrives too late is not brought in. */
  let showing = 0;
  /** Ends the dissolve in progress, if there is one: at once, with what it was bringing in. */
  let dissolve: (() => void) | null = null;
  /** Shows stop `n` in the grove at rest: at once, or faded in over what was there. */
  function show(n: number, how: 'now' | 'fade') {
    const asked = ++showing;
    station = n;
    worldEl.dataset.on = '';
    const p = place(shown, n);
    if (how === 'now') {
      dissolve?.();
      const put = () => {
        fading = false;
        // (With no frame of the loop to show yet, a clip's last frame stays until there is: wake.)
        if (p.loop.readyState >= 2) dropResting();
        reveal(n);
        wake();
      };
      if (hasPicture(shown, n)) { put(); return; }
      // Nothing of it to show yet (a very slow connection): whatever is on show stays until
      // there is, or the grove would be empty and the opening's picture show through it.
      fading = true;
      void drawable(p).then(() => { if (asked === showing) put(); });
      return;
    }
    fading = true;
    // (The still was asked for when the move was: it is there, but for a very slow connection.)
    void drawable(p).then(() => {
      if (asked !== showing) return;
      dissolve?.();
      if (resting) {
        // From the frame a clip stopped on: that lies on top, so it is what fades.
        reveal(n);
        resting.v.dataset.leave = '';
      } else {
        void getComputedStyle(p.loop).opacity; // (a new picture has to have been out of sight, to fade in)
        p.loop.style.zIndex = String(++top);
        p.loop.dataset.fade = '';
        delete p.loop.dataset.off;
      }
      // (On a clock of its own: a move asked for meanwhile does not cut it off. It is over
      // at the latest when that move's clip covers it.)
      const end = () => {
        window.clearTimeout(timer);
        dissolve = null;
        dropResting();
        reveal(n);
        if (station !== n) return; // (another is to fade in next)
        fading = false;
        wake();
      };
      const timer = window.setTimeout(end, CROSS_MS);
      dissolve = end;
      fadingTo = n;
    });
  }

  // ---- a move: one clip, and everything else timed from the frame it is showing ------------

  /** How far into its clip the move is on screen now (s). */
  function clipTime(m: Move, now: number): number {
    const v = m.clip.v;
    if (!m.begun) return 0;
    if (!m.byFrame) return v.currentTime;
    if (!m.frames) return 0;
    if (v.paused || v.ended) return v.ended ? v.duration : m.media;
    // (Between two frames of the clip: the screen refreshes more often than the clip does.)
    return Math.min(m.media + Math.max(0, now - m.shownAt) / 1000, m.media + 2 / tracks.fps);
  }

  /**
   * A flight is in the air: its clip has not brought the camera to rest yet. A clip is never
   * cut short, so a move asked for meanwhile follows it from its landing, where every clip
   * starts. (Not one that has stopped coming in: that one is taken over from the frame it
   * stopped on, as when nothing follows it.)
   */
  const inFlight = () => !!move && !move.landed && move.idle <= STALL_MS;

  function startMove(c: Clip, from: number, to: number): number {
    // A move asked for during another, or before the last one's loop took over: the new
    // clip appears over the old, which then goes.
    const old = move ? move.clip : resting;
    if (move && debug) log.push({ kind: 'followed', from: move.from, to: move.to, key: move.clip.key, frames: move.frames, landed: move.landed, lastFrame: Math.round(move.media * tracks.fps) });
    resting = null;
    // (A stop still waiting for its picture is not put on show once this has flown on.)
    showing++;
    pinned.delete(c.key);
    const track = tracks.moves[c.key] ?? null;
    const m: Move = {
      clip: c, from, to, track, bookAt: bookTime(tracks, c.key, from, to, bookChoice), told: false,
      landAt: landingOf(tracks, c.key, to), landed: false, idle: 0, fresh: false, handing: false, begun: false,
      media: 0, shownAt: 0, frames: 0, missed: 0, unshown: 0, presented: 0, first: 0, gaps: [], asked: performance.now(), firstAt: 0,
      byFrame: 'requestVideoFrameCallback' in c.v,
    };
    move = m;
    // Everything else stops: the loop this starts from holds its last frame under the clip.
    heroPlay(false);
    for (const p of places.values()) p.loop.pause();
    holdAnimations();
    if (track) { slices.prepare(track); slices.place(halvesAt(track, tracks.fps, 0)); }
    else slices.rest();
    root.dataset.sliced = '';
    worldEl.dataset.on = '';
    c.v.style.zIndex = String(++top);
    delete c.v.dataset.off;
    if (old && old !== c) {
      old.v.pause();
      // (Not to be played again before it is back on its first frame.)
      old.primed = false;
      old.priming = true;
      window.setTimeout(() => { if (move?.clip !== old) rewind(old); }, JOIN_MS + 50);
    }
    // The clip appears waiting on its first frame, and plays once it is fully there: the
    // move's first frames (the slash) are never spent on the join, or lost to it.
    const begin = () => {
      if (move !== m || m.begun) return;
      m.begun = true;
      // Whatever was still changing underneath is over, out of sight.
      dissolve?.();
      fading = false;
      if (sweep || turning) toSeam();
      // (Its loop not fetched yet, the clip still arriving: landOn brings the stop on.)
      if (m.from === 0 && m.to !== 0 && places.has(`${shown}/stop-${m.to}`)) reveal(m.to);
      if (m.byFrame) {
        const each: VideoFrameRequestCallback = (now, meta) => {
          if (move !== m) return;
          if (m.frames) {
            const lost = Math.max(0, Math.round((meta.mediaTime - m.media) * tracks.fps) - 1);
            m.missed += lost;
            // (The page hears of a frame only when it is free to listen: frames shown while it
            // was busy are in the browser's own count, presentedFrames. Those in neither were
            // not shown.)
            const unshown = Math.max(0, Math.round((meta.mediaTime - m.media) * tracks.fps) - (meta.presentedFrames - m.presented));
            m.unshown += unshown;
            if (unshown && debug) m.gaps.push([Math.round(meta.mediaTime * 1000), unshown]);
          } else { m.firstAt = now; m.first = Math.round(meta.mediaTime * tracks.fps); }
          m.presented = meta.presentedFrames;
          m.frames++;
          m.fresh = true;
          m.media = meta.mediaTime;
          m.shownAt = meta.expectedDisplayTime;
          c.v.requestVideoFrameCallback(each);
        };
        c.v.requestVideoFrameCallback(each);
      }
      void c.v.play().catch(() => undefined);
    };
    c.v.addEventListener('transitionend', begin, { once: true });
    window.setTimeout(begin, JOIN_MS + 50);
    return m.landAt * 1000 + JOIN_MS;
  }

  /** The stops are told of the arrival: the stop's book comes in, where it stands in the recording. */
  function tellArrival(m: Move) {
    if (m.told) return;
    m.told = true;
    if (m.to !== 0) station = m.to;
    freeAnimations();
    // (While another move waits, `landed` is about that one's arrival.)
    if (waiting) return;
    const tell = landed;
    landed = null;
    tell?.();
  }

  /** The move itself is over (the clip plays on for its half second at rest). */
  function land(m: Move) {
    m.landed = true;
    freeAnimations();
    // The text's two layers stay drawn, out of sight, for the next move (the way back is
    // cut along the same line): nothing has to be drawn as that move starts.
    slices.rest();
    if (m.to !== 0) {
      // (Closing: the way back has been asked for meanwhile, and waits for its clip.)
      if (state !== 'closing') {
        state = 'world';
        html.dataset.stage = 'world';
      }
      restHeroes();
    } else {
      delete root.dataset.sliced;
      state = 'hero';
      html.dataset.stage = 'hero';
      // (The name's ink starting costs the clip two or three frames on built-in graphics,
      // whenever it starts: tried two and twelve frames after the landing, 2026-12-23.)
      ink?.replay();
      // (Leaving again already: the whole name, for the cut to go through.)
      if (waiting) ink?.finish();
    }
    tellArrival(m);
  }

  /** The clip has stopped short: what stands in for a clip carries on from the frame it stopped on. */
  function stalled(m: Move) {
    if (m.landed) return handOver(m);
    const tell = landed;
    if (debug) log.push({ kind: 'stalled', from: m.from, to: m.to, key: m.clip.key, frames: m.frames });
    // (Not to be played again before it is all here.)
    m.clip.whole = false;
    const ms = without(m.from, m.to, true);
    landed = null;
    if (tell && !m.told) later(ms * APPEAR_AT, tell);
  }

  /** The clip is on its last frames: the loop that carries on from it starts underneath, and takes over on its first frame. */
  function handOver(m: Move) {
    m.handing = true;
    const p = m.to ? place(shown, m.to) : null;
    if (p) reveal(p.n);
    const next = p ? p.loop : hero(look);
    // (Day or night chosen on the way back: that look's opening, not the one that was waiting.)
    if (!p && next.dataset.on === undefined) faceHero();
    const over = () => {
      move = null;
      if (debug) {
        const kind = m.from === 0 ? 'to' : m.to === 0 ? 'back' : 'between';
        log.push({ kind, from: m.from, to: m.to, key: m.clip.key, frames: m.frames, missed: m.missed, unshown: m.unshown, gaps: m.gaps, firstFrame: m.first, lastFrame: Math.round(m.media * tracks.fps), startMs: Math.round(m.firstAt - m.asked) });
      }
    };
    const done = () => {
      if (move !== m) return;
      if (p && p.theme !== shown) return rest(); // (day or night chosen this very moment: the other theme's loop takes over)
      over();
      if (p) p.settled = true;
      else {
        delete worldEl.dataset.on;
        for (const { loop: l } of places.values()) { l.pause(); if (l.currentTime) l.currentTime = 0; }
      }
      rewind(m.clip);
      runChores();
      prepareNext();
    };
    /** The clip's last frame, which is the stop at rest, stays until the loop plays. */
    const rest = () => {
      over();
      resting = m.clip;
      reveal(m.to);
      runChores();
      wake();
    };
    // (Still on its way, after a jump.)
    if (p && (!p.film || next.error || next.readyState < 2)) return rest();
    if (next.error || next.readyState < 2) {
      done();
      heroPlay(true);
      return;
    }
    if (next.currentTime) next.currentTime = 0;
    void next.play().catch(() => undefined);
    if ('requestVideoFrameCallback' in next) next.requestVideoFrameCallback(done);
    else setTimeout(done, 50);
    // (A frame that is never heard of must not hold everything up.)
    window.setTimeout(done, HAND_MS);
  }

  /** Ends a move at once (another was asked for, or the page is jumping elsewhere). */
  function dropMove() {
    dissolve?.();
    fading = false;
    dropResting();
    const m = move;
    if (!m) return;
    move = null;
    landed = null;
    freeAnimations();
    slices.hide();
    rewind(m.clip);
  }

  // ---- where each stop's book stands, from the recording's own camera ------------------

  const spot = { nx: 0.5, ny: 0.5, ahead: false };
  const world: StopsWorld = {
    setPlace() { /* The lantern lights in the recording. */ },
    anchor(n) {
      if (n !== station) return null;
      const a = tracks.clips[`stop-${n}`]?.anchor ?? null;
      if (!a) return null;
      spot.nx = a[0]; spot.ny = a[1]; spot.ahead = !!a[2];
      return { point: spot as unknown as Vector3, side: a[3] };
    },
    project() {
      const { x, y } = cover(tracks.width, tracks.height, innerWidth, innerHeight, spot.nx, spot.ny);
      return { x, y, ahead: spot.ahead };
    },
  };

  // ---- the opening's moves without a clip: the page's own cut over a picture of the opening ---------

  const shot = document.createElement('canvas');
  let cut: Cut | null = null;
  function capture() {
    const ratio = Math.min(1.5, devicePixelRatio || 1);
    const w = Math.round(innerWidth * ratio);
    const h = Math.round(innerHeight * ratio);
    if (shot.width !== w || shot.height !== h) { shot.width = w; shot.height = h; }
    const ctx = shot.getContext('2d');
    const v = heroes[look];
    const img = stills.querySelector<HTMLImageElement>(`img.hero__fallback-${theme()}`);
    const source = v && v.readyState >= 2 ? v : img;
    if (ctx && source) {
      const sw = source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth;
      const sh = source instanceof HTMLVideoElement ? source.videoHeight : source.naturalHeight;
      if (sw && sh) {
        const k = Math.max(w / sw, h / sh);
        ctx.drawImage(source, (w - sw * k) / 2, (h - sh * k) / 2, sw * k, sh * k);
      }
    }
    cut ??= createCut({ root, canvas: shot, phone: phone.matches });
    cut.capture();
  }

  // ---- ready for the first move ---------------------------------------------------------

  // (A browser that cannot play the recordings shows each stop's still instead: ready at once.)
  // Only the very first move waits here for its clip (stops.ts holds it, to WAIT_MAX at
  // most). On a slow connection nothing was fetched for it, so nothing is waited for.
  const isReady = () => {
    if (moved || sparing()) return true;
    const key = keyFor(0, 1);
    const p = places.get(`${shown}/stop-1`);
    const c = key ? clips.get(key) : undefined;
    if (!p || !c) return false;
    return !!c.v.error || !!p.loop.error || (usable(c) && p.loop.readyState >= 3);
  };
  let waiters: (() => void)[] = [];
  let giveUp = 0;
  /** When the first move began to be kept back (ms; 0: it is not), and when it was let go, after how long. */
  let keptSince = 0;
  const freed = { at: -1e9, after: 0 };
  const release = () => {
    window.clearTimeout(giveUp);
    giveUp = 0;
    if (keptSince) { freed.at = performance.now(); freed.after = freed.at - keptSince; keptSince = 0; }
    const now = waiters;
    waiters = [];
    now.forEach((fn) => fn());
  };
  const whenReady = (fn: () => void) => {
    if (isReady()) return fn();
    waiters.push(fn);
    keptSince ||= performance.now();
    // (Then it goes, clip or not: `moved`, or it would be held again.)
    giveUp ||= window.setTimeout(() => { moved = true; release(); }, WAIT_MAX);
  };

  // ---- travelling: the live stage's states and timings ---------------------------------

  html.dataset.stage = 'hero';
  const stopEls = () => [root, ...document.querySelectorAll<HTMLElement>('main [data-stop], body > [data-stop]')];
  const stationOf = (stop: number) => (stop === 0 ? 0 : Number(stopEls()[stop]?.dataset.station ?? stop));

  function finishOpen() {
    dropMove();
    cut?.finish();
    cut?.hide();
    state = 'world';
    html.dataset.stage = 'world';
    restHeroes();
  }
  function finishClose() {
    dropMove();
    cut?.finish();
    cut?.hide();
    // (Begun at a stop without the opening's loop, sparing: this is where it is first wanted.)
    if (look !== options.mode() || !heroes[look]) faceHero();
    delete worldEl.dataset.on;
    for (const p of places.values()) p.loop.pause();
    delete root.dataset.sliced;
    const back = state !== 'hero';
    state = 'hero';
    html.dataset.stage = 'hero';
    heroPlay(true);
    if (back) ink?.replay();
    prepareNext();
  }
  function enter(target: number) {
    if (state !== 'world') {
      root.dataset.sliced = '';
      finishOpen();
      for (const p of places.values()) if (p.n !== target) p.loop.dataset.off = '';
    } else dropMove();
    if (sweep || turning) toSeam();
    show(target, 'now');
  }

  /** Whether a clip can play this instant. (The way back lands on the opening's loop, which has to be there under it.) */
  const startable = (c: Clip, to: number) => usable(c) && (to !== 0 || hero(options.mode()).readyState >= 2);

  /**
   * The loop a clip lands on: the one that is here, or fetched now. Not alongside a clip
   * that is still arriving, though: that one was started on the reckoning that it has the
   * line to itself, so the loop is fetched once the clip is all here (or as it ends: handOver
   * holds the clip's last frame, which is the stop at rest, until the loop plays).
   */
  function landOn(c: Clip, to: number): Place | null {
    const had = places.get(`${shown}/stop-${to}`);
    if (had || full(c)) return had ?? place(shown, to);
    const whenHere = () => {
      if (!full(c) && !c.v.error) return;
      c.v.removeEventListener('progress', whenHere);
      c.v.removeEventListener('suspend', whenHere);
      const m = move;
      if (m?.clip !== c || m.handing || m.to === 0) return;
      const p = place(shown, m.to);
      // (From the opening the stop lies under the clip from its first frame: startMove.)
      if (m.begun && m.from === 0 && !m.landed) reveal(m.to);
    };
    c.v.addEventListener('progress', whenHere);
    c.v.addEventListener('suspend', whenHere);
    return null;
  }

  /** Plays a move as its clip. */
  function fly(c: Clip, from: number, to: number): number {
    // (Started while it is still arriving: on the reckoning that it has the line to itself.)
    if (!full(c)) makeWay(c.key, to);
    if (to === 0) {
      // The opening waits under it, on its first frame, in the look now chosen.
      faceHero();
    } else if (from === 0) {
      cut?.finish();
      cut?.hide();
      state = 'opening';
      html.dataset.stage = 'opening';
      shown = theme();
      delete set(shown).dataset.out;
      // (Nothing of the grove shows while the clip joins over the opening: its stop comes on
      // underneath once the clip covers the picture, in startMove.)
      for (const p of places.values()) { p.loop.dataset.off = ''; p.loop.pause(); }
      const { loop } = landOn(c, to) ?? {};
      if (loop?.currentTime) loop.currentTime = 0;
    } else {
      state = 'world';
      html.dataset.stage = 'world';
      // (Under the clip the stop being left stays as it is. The loop of the next is fetched
      // now if it was not, and comes on underneath as the clip ends: handOver.)
      landOn(c, to);
    }
    return startMove(c, from, to);
  }

  /** Makes a move that has no clip, or whose clip did not come in time, or stopped short part of the way (`midway`). */
  function without(from: number, to: number, midway = false): number {
    if (to === 0) {
      // The opening is back underneath at once, and its two halves slide home over it.
      dropMove();
      faceHero();
      delete worldEl.dataset.on;
      for (const p of places.values()) p.loop.pause();
      keepClips(0);
      heroPlay(true);
      capture();
      cut?.close(CLOSE_MS);
      later(CLOSE_MS, finishClose);
      return CLOSE_MS;
    }
    if (from === 0 && !midway) {
      // The page's own cut, over the stop's still.
      dropMove();
      // (Asked for during the way back: the name is whole for the cut to go through.)
      if (state === 'closing') { ink?.replay(); ink?.finish(); }
      capture();
      const timing = cut!.open();
      const ms = timing.hold + timing.reveal + 250 + 160 * Math.max(0, to - 1);
      state = 'opening';
      html.dataset.stage = 'opening';
      root.dataset.sliced = '';
      heroPlay(false);
      shown = theme();
      delete set(shown).dataset.out;
      // (The first stop was laid out ready under the hidden grove: it is not what comes on.)
      for (const p of places.values()) if (p.n !== to) p.loop.dataset.off = '';
      show(to, 'now');
      keepClips(to);
      later(ms, () => { finishOpen(); wake(); });
      return ms;
    }
    if (move) {
      // Another flight was still playing: it stops on its frame, and the still comes in from there.
      dropResting();
      resting = move.clip;
      resting.v.pause();
      move = null;
      freeAnimations();
      slices.rest();
    }
    if (state !== 'world') restHeroes();
    state = 'world';
    html.dataset.stage = 'world';
    show(to, 'fade');
    keepClips(to);
    return CROSS_MS;
  }

  /**
   * Only the next move is loaded ahead. For any other, the pointer coming onto a link to a
   * stop (or the keyboard reaching it) says which is wanted: its clip and the stop's still
   * are fetched then, often head start enough for the flight to play. One at a time.
   */
  let aimed: string | null = null;
  /** The station whose name the pointer is on now, and the one whose name the keyboard is on; and which of the two came last. */
  let pointed: number | null = null;
  let focused: number | null = null;
  let byKeys = false;
  const wanted = () => (byKeys ? focused ?? pointed : pointed ?? focused);
  function aim(target: number) {
    if (!generous() || busy() || !prepared || (state !== 'hero' && state !== 'world')) return;
    const from = state === 'hero' ? 0 : station;
    const key = from === target ? null : keyFor(from, target);
    if (key === aimed) return;
    if (aimed) pinned.delete(aimed);
    aimed = key;
    if (key) {
      pinned.add(key);
      const c = clip(key);
      if (target !== 0) picture(theme(), target);
      // (The way back, if it is still on its way, gives up the line to it: it is fetched again after.)
      if (!arrived(c.v)) {
        for (const k of planFor(from).then) {
          const t = clips.get(k);
          if (!t || k === key || t.v.error || full(t) || move?.clip === t || resting === t) continue;
          letGo(t.v);
          clips.delete(k);
        }
      }
    }
    // (The one aimed at before is let go, still on its way or not, unless the plan keeps it.)
    keepClips(from);
    fetchMore(from);
  }
  let aiming = 0;
  const aimAt = (e: Event) => {
    const byKeyboard = e.type === 'focusin';
    if (byKeyboard) focused = null;
    else { window.clearTimeout(aiming); pointed = null; }
    byKeys = byKeyboard;
    const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a[href^="#"]') : null;
    if (!a) return;
    const id = a.getAttribute('href')!.slice(1);
    const stop = id === 'top' ? root : document.getElementById(id)?.closest<HTMLElement>('[data-stop]');
    const i = stop ? stopEls().indexOf(stop) : -1;
    if (i < 0) return;
    const target = stationOf(i);
    // (A pointer only passing over the links on its way elsewhere fetches nothing. While a
    // move plays nothing is fetched either: the name it rests on is aimed at when that is over.)
    // (A name that is clicked does not keep the focus: the stop's heading takes it on arrival.)
    if (byKeyboard) { focused = target; aim(target); }
    else aiming = window.setTimeout(() => { pointed = target; byKeys = false; aim(target); }, AIM_MS);
  };
  document.addEventListener('pointerover', aimAt, { passive: true });
  document.addEventListener('focusin', aimAt);
  // (Gone from the page, or from every name: no longer resting on one.)
  document.documentElement.addEventListener('pointerleave', () => { window.clearTimeout(aiming); pointed = null; }, { passive: true });
  document.addEventListener('focusout', () => { focused = null; });

  /**
   * A move starts to wait for its clip (see loop for how the wait ends). `held`: how long it
   * has been kept back already, as the first move, for the clip to the first stop (ms). If
   * that is its own clip, it has what is left of the wait; and if it was kept back to the
   * end (WAIT_MAX), the still is not kept back much longer, whichever clip it is.
   */
  function holdFor(key: string | null, from: number, to: number, held: number, unasked: boolean) {
    const short = sparing() || held >= WAIT_MAX - 100;
    const grace = short ? SHORT_GRACE_MS : key !== null && key === keyFor(0, 1) ? Math.max(SHORT_GRACE_MS, CLIP_GRACE_MS - held) : CLIP_GRACE_MS;
    waiting = { key, from, to, since: performance.now(), grace, unasked };
    if (!inFlight()) makeWay(key, to);
  }

  function travel(_from: number, to: number, how: Travel): number {
    eggs.stop();
    // (The first move, let go just now after being kept back for its clip: whenReady.)
    const held = performance.now() - freed.at < 100 ? freed.after : 0;
    // (The clip aimed at is this move's, or no longer wanted: either way it is let go as any other.)
    if (aimed) { pinned.delete(aimed); aimed = null; }
    clearLater();
    landed = null;
    showing++;
    // (The calm fade's veil, if its timer has just been dropped: a calm move lowers it again below.)
    veil++;
    delete html.dataset.fading;
    const target = stationOf(to);
    if (waiting) {
      // Asked for something else while a move waited for its clip: the picture never left.
      if (waiting.to === 0 && target !== 0) { state = 'world'; html.dataset.stage = 'world'; }
      waiting = null;
    }
    if (target !== 0) {
      moved = true;
      if (state === 'hero') ink?.finish();
    }
    if (how === 'instant') {
      if (to === 0) finishClose();
      else enter(target);
      return 0;
    }
    if (how === 'calm') {
      html.dataset.fading = '';
      const mine = veil;
      if (target !== 0) picture(theme(), target);
      later(FADE_MS / 2, () => { if (to === 0) finishClose(); else enter(target); });
      later(FADE_MS, () => {
        const lift = () => { if (mine === veil) delete html.dataset.fading; };
        if (target === 0 || hasPicture(shown, target)) return lift();
        // (A very slow connection: the veil stays down until the stop's still is under it.)
        void Promise.race([drawable(place(shown, target)), new Promise((done) => setTimeout(done, STILL_MAX))]).then(lift);
      });
      return FADE_MS;
    }
    // The page's own cut, where it was standing in, is finished at once.
    if (state === 'opening' && !move) finishOpen();
    if (state === 'closing' && !move) {
      // So are its closing halves: the opening is whole again, name and all, and stays so
      // while the move waits for its clip.
      cut?.finish();
      cut?.hide();
      delete worldEl.dataset.on;
      delete root.dataset.sliced;
      state = 'hero';
      html.dataset.stage = 'hero';
      ink?.replay();
      ink?.finish();
    }
    // Where the picture really is, or the clip on show is going: not where a move that was
    // still waiting would have gone.
    const from = move ? move.to : state === 'hero' || state === 'closing' ? 0 : station;
    if (from === target) {
      // Back to where the picture is: that is where it stays.
      if (move) return 0;
      if (target !== 0) {
        // (Its own dissolve carries on. One still awaited, or another stop's, is asked for anew.)
        if (!(dissolve && fadingTo === target)) show(target, fading ? 'fade' : 'now');
      }
      else prepareNext();
      return 0;
    }
    if (target === 0) {
      state = 'closing';
      html.dataset.stage = 'closing';
      ink?.hide();
    }
    const key = motion.matches ? null : keyFor(from, target);
    const after = inFlight();
    // (Beside a flight that is still arriving as it plays, nothing is fetched: this move's
    // clip is asked for once that one is all here, or has landed. See loop.)
    const alone = after && !!move && !full(move.clip);
    const c = !key ? undefined : alone ? clips.get(key) : clip(key);
    if ((!c || c.v.error) && from === 0 && !hasPicture(theme(), target)) {
      // No clip for it, and not even its still yet: it waits like a clip that is late (loop).
      holdFor(key, from, target, held, alone);
      if (!alone) picture(theme(), target);
      return CROSS_MS;
    }
    if ((!c || c.v.error) && !after) return without(from, target);
    if (c && !c.v.error && startable(c, target) && !after) return fly(c, from, target);
    // Its clip is not here yet (or not on its first frame), or a flight is in the air: the
    // scene stays as it is, moving, and that flight plays on to its landing. See loop for
    // how the wait ends.
    holdFor(key, from, target, held, alone);
    // (Its still meanwhile, should the clip not make it. The loop waits, so as not to slow the clip down.)
    if (target !== 0 && !alone) picture(theme(), target);
    return (key && (c || alone) ? landingOf(tracks, key, target) * 1000 : CROSS_MS) + JOIN_MS;
  }

  // The easter eggs that can be drawn lightly over the recording (eggs.ts): only at rest,
  // and gone the instant a move is asked for, so that a move still plays one thing.
  const eggs = mountRecordedEggs({
    layer: stageEl,
    atRest: () => !busy() && !resting && !fading && !sweep && !turning && (state === 'world' || (state === 'hero' && inkOver && prepared)),
    station: () => (state === 'hero' ? 0 : station),
    theme,
    reducedMotion: () => motion.matches,
    seam: () => (state === 'hero' ? options.seam() : worldSeam),
    textRects: () => stops.textRects(),
  });

  const stops: Stops = mountStops(root, {
    travel,
    ready: isReady,
    whenReady,
    // A recorded move tells the stops itself when it has arrived.
    arrival(done) {
      if ((!move || move.told) && !waiting) return false;
      landed = done;
      return true;
    },
    whenQuiet: quiet,
  }, {
    reducedMotion: () => motion.matches,
    night: () => theme() === 'night',
  });

  // ---- day and night ---------------------------------------------------------------------

  on('aj:mode', ({ mode }) => {
    const next = visibleTheme(mode);
    if (state === 'hero' || state === 'closing') {
      // The opening: the new look's loop sweeps in with the seam.
      const ready = !!heroes[mode] && heroes[mode]!.readyState >= 3;
      const v = hero(mode);
      // (Not before the first move has been made ready: see the start, below.)
      if (ready && inkOver && prepared && !move) void v.play().catch(() => undefined);
      showHero(mode, ready);
    }
    if (next !== shown) {
      const old = places.get(`${shown}/stop-${station}`);
      shown = next;
      delete set(next).dataset.out;
      if (move || worldEl.dataset.on === undefined) {
        toSeam();
        // (The loop the flight lands on is the new theme's. Beside a clip that is still arriving
        // it is not fetched: handOver asks for it, and holds the clip's last frame until it plays.)
        if (move?.to && full(move.clip)) place(next, move.to);
      }
      else {
        // At a stop: the other theme's recording of the same moment, uncovered by the sweep.
        const at = station;
        const fresh = place(next, at);
        if (old && !old.loop.paused && fresh.film) fresh.loop.currentTime = old.loop.currentTime;
        show(at, 'now');
        sweep = null;
        const turn = turning = {};
        let patience = 0;
        const uncover = () => {
          if (turning !== turn) return;
          // (A stop is dissolving in underneath, or still awaited there: once it is whole.
          // Not for ever: a picture that never comes must not keep the old theme on show.)
          patience ||= performance.now() + STILL_MAX;
          if (fading && performance.now() < patience) { window.setTimeout(uncover, 100); return; }
          turning = null;
          // A move asked for while this waited dropped the new picture's own coming on (show):
          // the stop the picture is at comes on in the new theme now, under the sweep.
          if (!move && state === 'world') reveal(station);
          if (motion.matches) toSeam();
          else sweep = { from: worldSeam, to: seamFor(next), start: performance.now() };
        };
        // (Fetched only now, it has nothing to show for a moment: the change waits for its
        // still, with or without a sweep, or the grove would be empty meanwhile.)
        if (hasPicture(next, at)) uncover();
        else void Promise.race([drawable(fresh), new Promise((done) => setTimeout(done, STILL_MAX))]).then(uncover);
      }
    }
    // (At a stop the split opening is out of sight already.)
    if (state === 'world') dropSplit();
    if (!busy()) prepareNext();
  });

  // ---- start: the opening's still, what the first move needs, then the opening's loop ------

  // (Begun at a stop, from a link or a reload, on a slow connection: the opening's loop is
  // not fetched until the way back to it is taken. The stills lie under the grove meanwhile.)
  const first = state !== 'hero' && sparing() ? null : hero(look);
  const started = new Promise<void>((done) => {
    first?.addEventListener('playing', () => done(), { once: true });
    first?.addEventListener('error', () => done(), { once: true });
  });
  if (first) showHero(look);
  // Once the name's ink show is over the picture is still for a moment. In that moment
  // the first move's clip, the grove's loop, the text's layers and the first stop's book
  // are made ready, and the opening's loop starts only when the book has been drawn.
  // Doing this as the loop began (as it did at first) froze the loop twice in its first
  // half second, for about 0.15 s each time on built-in graphics; doing it sooner froze
  // the ink show's falling drop instead.
  const ready = () => {
    if (prepared) return;
    prepared = true;
    if (inkOver && atHero()) heroPlay(true);
  };
  void inkSettled().then(() => {
    inkOver = true;
    // (Two frames more, for what was drawn last to reach the screen. A page in a tab that
    // is not showing draws nothing: the loop then starts regardless.)
    prepareNext(() => requestAnimationFrame(() => requestAnimationFrame(ready)));
    window.setTimeout(ready, PREPARE_MAX);
  });
  void Promise.race([started, inkSettled().then(() => new Promise((done) => setTimeout(done, 4000)))]).then(() => {
    root.dataset.ready = '';
  });
  // The other look is fetched when the switch is about to be used.
  document.querySelector('[data-daynight="toggle"]')?.addEventListener('pointerenter', () => {
    if (atHero()) hero(theme() === 'night' ? 'day' : 'night');
  });
  addEventListener('resize', () => { if (atHero() && !move) prepareNext(); });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    // (A browser may stop videos in a tab out of sight, or refuse to start them.)
    if (move?.begun && !move.handing && move.clip.v.paused && !move.clip.v.ended) void move.clip.v.play().catch(() => undefined);
    for (const c of clips.values()) quiet(() => prime(c));
  });

  let last = performance.now();
  function loop(now: number) {
    const frameMs = now - last;
    last = now;
    if (waiters.length && state === 'hero') {
      if (isReady()) release();
      else {
        const c = clips.get(keyFor(0, 1) ?? '');
        if (c) prime(c);
      }
    }
    if (waiting) {
      const w = waiting;
      // (The look may have been changed while it waited: the move is the new look's.)
      const key = keyFor(w.from, w.to);
      // (Beside a flight that is still arriving as it plays, nothing is fetched: travel.)
      const alone = inFlight() && !!move && !full(move.clip);
      if (key !== w.key) {
        w.key = key;
        w.unasked = true;
        // (The other look's clip, still on its way, makes way for this one, which has its full time to come.)
        if (!inFlight()) { makeWay(key, w.to); w.since = now; }
      }
      if (w.unasked && !alone) {
        w.unasked = false;
        if (key) clip(key);
        if (w.to !== 0) picture(theme(), w.to);
      }
      const c = key ? clips.get(key) : undefined;
      if (inFlight()) {
        // The flight on show plays to its landing first: this one's clip has until then, and
        // its usual moment after, to come in. (It is fetched meanwhile, and played up to its
        // first frame only after the landing: during a flight nothing else is decoded.)
        w.since = now;
      } else if (c && startable(c, w.to)) {
        waiting = null;
        fly(c, w.from, w.to);
      } else if (w.from === 0 && w.to !== 0 && (!c || c.v.error || now - w.since > w.grace) && !hasPicture(theme(), w.to) && now - w.since < STILL_MAX) {
        // No clip, and the stop's still is not here either: the opening stays as it is
        // sooner than be cut open onto nothing.
        if (c && !c.v.error) prime(c);
      } else if (!c || c.v.error || now - w.since > w.grace) {
        // It never came. The stops hear of the arrival as they would of a timed move's.
        waiting = null;
        const tell = landed;
        landed = null;
        const ms = without(w.from, w.to);
        if (tell) later(ms * APPEAR_AT, tell);
      } else prime(c);
    }
    if (chores.length && !busy()) runChores();
    const m = move;
    if (m) {
      const t = clipTime(m, now);
      if (!m.landed) {
        if (m.track) slices.place(halvesAt(m.track, tracks.fps, t));
        if (t >= m.landAt || m.clip.v.ended || m.clip.v.error) land(m);
        else if (t >= m.bookAt) tellArrival(m);
      }
      if (m.landed && !m.handing && (m.clip.v.ended || m.clip.v.error || t >= m.clip.v.duration - 2.5 / tracks.fps)) handOver(m);
      if (m.begun && !m.handing) {
        m.idle = idleAfter(m.idle, frameMs, m.fresh || (!m.byFrame && t !== m.media));
        m.fresh = false;
        if (!m.byFrame) m.media = t;
        // (A move waiting to follow it ends the wait for it too.)
        if (m.idle > STALL_MS && !waiting) stalled(m);
      }
    }
    if (sweep) {
      const k = Math.min(1, (now - sweep.start) / SWEEP_MS);
      setWorldSeam(sweep.from + (sweep.to - sweep.from) * k * k * (3 - 2 * k));
      if (k >= 1) {
        sweep = null;
        settle();
        if (!busy() && state === 'world') keepPlaces(station);
      }
    }
    stops.update(state === 'world' || (state === 'opening' && (!move || move.told)) ? world : null, now);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
}
