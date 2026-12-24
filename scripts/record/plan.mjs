// What record.mjs records and encode.mjs encodes: every clip, how long it is, and which
// recording it has to end on. Stations: 0 the opening, 1 to 5 the stops.
import { execFile, spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ffmpeg from '../ffmpeg.mjs';

export const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? fallback : process.argv[i + 1]; };
export const flag = (name) => process.argv.includes(`--${name}`);

export const FPS = 60;
export const STOPS = 5;
export const IDS = ['top', 'stealth', 'aurora', 'java-marking-system', 'skills', 'contact'];
/** The half second at rest that ends each move, in frames. */
export const REST = 0.5 * FPS;
/** Work files (gigabytes while recording): out of the project, which a sync client may watch. */
export const WORK = join(tmpdir(), 'portfolio-record');
/** The near-lossless films. --mezz <folder>: another set of them (a trial recording), leaving the site's own alone. */
export const MEZZ = arg('mezz', join(WORK, 'mezz'));

// ---- how long each move takes: the live site's own timings -----------------------------
// Copied from src/world/stage.ts (CLOSE_MS, flightMs, TRANSITIONS, travel), src/world/cut.ts
// (SLASH + STILL + 40, REVEAL) and src/journey/stops.ts (APPEAR_AT, LANTERN_MS). The
// recorder checks each clip against them (see check() there), so a change shows up.
const CLOSE_MS = 900;
const HOLD = 110 + 190 + 40;
const REVEAL = 1150;
const APPEAR_AT = 0.62;
const LANTERN_MS = 900;
/** Neighbours, going forward: the companion's lead, the flight, and how long the companion plays. */
const TRANSITIONS = {
  2: { lift: 380, fly: 1300, ms: 1900 },
  3: { lift: 200, fly: 1450, ms: 2000 },
  4: { lift: 300, fly: 1400, ms: 2000 },
  5: { lift: 250, fly: 1400, ms: 2100 },
};

/**
 * One move's timings. `flightS`: the camera arrives. `appearS`: the live site shows the
 * stop's content (null for the opening). `landS`: everything is over: the camera at rest,
 * the companion (crane, ribbon, papers, streamers) gone and the stop's lantern fully lit.
 * The clip is `landS` and then REST frames.
 */
export function timing(from, to) {
  let flight; let end;
  if (to === 0) flight = end = CLOSE_MS;
  else {
    const step = from === to - 1 ? TRANSITIONS[to] : undefined;
    if (from === 0) flight = HOLD + REVEAL + 250 + 160 * (to - 1);
    else if (step) flight = step.lift + step.fly;
    else flight = Math.min(1500, 1050 + 160 * (Math.abs(to - from) - 1));
    end = Math.max(flight, step?.ms ?? 0, to <= 3 ? flight * APPEAR_AT + LANTERN_MS : 0);
  }
  // (One frame over: the page's timers go off on the first frame after they are due.)
  const land = to === 0 ? Math.round(end * FPS / 1000) : Math.ceil(end * FPS / 1000) + 1;
  const s = (v) => Math.round(v * 1e4) / 1e4;
  return { land, frames: land + REST, landS: s(land / FPS), flightS: s(flight / 1000), appearS: to === 0 ? null : s(flight * APPEAR_AT / 1000) };
}

// ---- the clips -------------------------------------------------------------------------

/** The order things are recorded in: as visitors meet them, so the most useful clips are done first. */
const phaseOf = (look, from, to) => {
  if (look === 'split') return 6;
  if (to === from + 1) return 1; // the way forward, each with its stop's loop
  if (to === 0) return 2; // back to the opening
  if (to === from - 1) return 3; // one stop back
  return from === 0 ? 4 : 5; // from the opening to a later stop; jumps between stops
};

/**
 * Every move of a look, each with the loop recorded straight after it, if any: that loop
 * carries on from it, so the two are always recorded together. `onto` is the move whose
 * last frames this one must end on, so that it too runs into that loop.
 */
function takesOf(look, loopFrames) {
  const takes = [];
  const loop = (name, n) => ({ look, name, kind: 'loop', at: n, frames: loopFrames });
  if (look === 'split') {
    // The first visit's opening: the grove behind it follows the system's setting.
    for (const scheme of ['day', 'night']) for (let n = 1; n <= STOPS; n++) {
      takes.push({ look, scheme, phase: 6, name: `m-0-${n}-${scheme}`, kind: 'move', from: 0, to: n, ...timing(0, n), onto: { look: scheme, name: `m-${n - 1}-${n}` } });
      const first = n === 1 && scheme === 'day';
      takes.push({ look, scheme, phase: 6, name: `m-${n}-0-${scheme}`, kind: 'move', from: n, to: 0, ...timing(n, 0), ...(first ? { loop: loop('hero', 0) } : { onto: { look, name: 'm-1-0-day' } }) });
    }
    return takes;
  }
  for (let from = 0; from <= STOPS; from++) for (let to = 0; to <= STOPS; to++) {
    if (from === to) continue;
    // Each loop follows the move a visitor going forward arrives by (the opening's, the way back from the first stop).
    const lead = to === 0 ? 1 : to - 1;
    takes.push({ look, scheme: look, phase: phaseOf(look, from, to), name: `m-${from}-${to}`, kind: 'move', from, to, ...timing(from, to),
      ...(from === lead ? { loop: loop(to === 0 ? 'hero' : `stop-${to}`, to) } : { onto: { look, name: `m-${lead}-${to}` } }) });
  }
  return takes;
}

/** Every take of these looks, in recording order (within a phase: day, then night). */
export const planOf = (looks, loopFrames) => looks.flatMap((look) => takesOf(look, loopFrames)).sort((a, b) => a.phase - b.phase);

export const mezzOf = (c) => join(MEZZ, c.look, `${c.name}.mp4`);
export const infoOf = (c) => join(MEZZ, c.look, `${c.name}.json`);
export const readJson = (file, fallback = null) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return fallback; } };
/** Recorded already (a loop: at least as long as wanted). */
export const recorded = (c) => {
  const frames = existsSync(mezzOf(c)) ? readJson(infoOf(c))?.frames : undefined;
  return c.kind === 'loop' ? frames >= c.frames : frames === c.frames;
};

// ---- ffmpeg ----------------------------------------------------------------------------

export const run = (args) => new Promise((done, fail) => {
  execFile(ffmpeg, ['-y', '-hide_banner', '-loglevel', 'error', ...args], { maxBuffer: 1 << 26 }, (error, _out, err) => (error ? fail(new Error(err || error.message)) : done()));
});
/** Decodes the whole file and counts its frames; throws if any part of it does not decode. */
export const countFrames = (file) => new Promise((done, fail) => {
  const p = spawn(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-xerror', '-i', file, '-map', '0:v', '-progress', 'pipe:1', '-f', 'null', '-']);
  let out = ''; let err = '';
  p.stdout.on('data', (d) => { out += d; });
  p.stderr.on('data', (d) => { err += d; });
  p.on('error', fail);
  p.on('close', (code) => (code || err ? fail(new Error(`${file}: ${err || `ffmpeg exit ${code}`}`)) : done(Number([...out.matchAll(/frame=\s*(\d+)/g)].at(-1)?.[1] ?? 0))));
});
export const COLOR = ['-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-color_range', 'tv'];
