// Films every move ten times, both directions, and counts the moves with a visible skip
// (the screen holding one picture for 60 ms or more while the flight should be moving).
//   node scripts/perf/allmoves.mjs [--mode day|night] [--query quality=recorded] [--dist dist] [--pairs 0-1,1-2] [--moves 10] [--label all]
// One browser at a time; nothing else should run on the graphics card meanwhile.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { RESULTS, ROOT } from './lib.mjs';

const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? fallback : process.argv[i + 1]; };
const MODE = arg('mode', 'day');
const QUERY = arg('query', 'quality=recorded');
const DIST = arg('dist', 'dist');
const MOVES = arg('moves', '10');
const LABEL = arg('label', 'all');
const IDS = ['top', 'stealth', 'aurora', 'java-marking-system', 'skills', 'contact'];
const all = []; for (let a = 0; a < 6; a++) for (let b = a + 1; b < 6; b++) all.push([a, b]);
const pairs = arg('pairs', null) ? arg('pairs').split(',').map((p) => p.split('-').map(Number)) : all;
const lengths = JSON.parse(readFileSync(resolve(ROOT, DIST, 'recorded', 'tracks.json'), 'utf8')).lengths ?? {};
const node = process.execPath;
const here = (name) => resolve(ROOT, 'scripts', 'perf', name);
const run = (file, args) => { try { return execFileSync(node, [file, ...args], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 900000 }); } catch (e) { return `${e.stdout ?? ''}\nFAILED: ${e.message.slice(0, 300)}`; } };
/** The part of the move in which the picture should be changing all the time (ms after the click). */
function window(a, b) {
  const len = lengths[`${MODE}/m-${a}-${b}`];
  if (b === 0) return [150, 500];
  if (a === 0) return [600, Math.round((len?.landS ?? 2) * 1000) + 50];
  const flight = Math.round((len?.flightS ?? 1.5) * 1000);
  return [250, flight - 250];
}
const rows = [];
mkdirSync(join(RESULTS, 'film'), { recursive: true });
for (const [a, b] of pairs) {
  const label = `${LABEL}-${MODE}-${a}-${b}`;
  const filmed = run(here('film2.mjs'), ['--label', label, '--query', QUERY, '--dist', DIST, '--mode', MODE, '--scheme', MODE === 'night' ? 'dark' : 'light', '--moves', MOVES, '--from', IDS[a], '--to', IDS[b], '--region', '--now', '--keep']);
  const folder = join(RESULTS, 'film', label);
  // The way back to the opening is filmed again over the middle of the screen: for its first
  // third of a second the corner is the opening's still shore, and what moves is the book
  // fading away over it (the same view as the stage-1 test of that move).
  const backFolder = a === 0 ? join(RESULTS, 'film', `${label}-book`) : folder;
  if (a === 0) run(here('film2.mjs'), ['--label', `${label}-book`, '--query', QUERY, '--dist', DIST, '--mode', MODE, '--scheme', MODE === 'night' ? 'dark' : 'light', '--moves', MOVES, '--from', IDS[a], '--to', IDS[b], '--region', '--area', 'book', '--now']);
  const row = { pair: `${a}-${b}`, filmError: /FAILED|nothing filmed/.test(filmed) ? filmed.split('\n').slice(-3).join(' ').slice(0, 300) : undefined };
  for (const [kind, from, to] of [['to', a, b], ['back', b, a]]) {
    const [w0, w1] = window(from, to);
    const from0 = kind === 'back' ? backFolder : folder;
    const out = run(here('holds.mjs'), [from0, '60', kind, String(w0), String(w1)]);
    const m = /MOVES WITH A HOLD[^:]*: (\d+) of (\d+)/.exec(out);
    row[`${from}>${to}`] = m ? { skips: Number(m[1]), of: Number(m[2]), window: [w0, w1] } : { error: out.split('\n').slice(-2).join(' ').slice(0, 200) };
    writeFileSync(join(from0, `holds-${kind}.txt`), out);
    // What the page itself says of those moves: how many really played their clip (the still
    // stands in for one that is late), when the clip's first frame showed, frames not shown.
    try {
      const { results } = JSON.parse(readFileSync(join(from0, 'result.json'), 'utf8'));
      const pages = results.map((r) => r[kind]?.page).filter(Boolean);
      const own = pages.filter((p) => p.from === from && p.to === to && p.kind !== 'stalled');
      Object.assign(row[`${from}>${to}`], {
        clipPlayed: `${own.length} of ${results.length}`,
        startMs: own.map((p) => p.startMs),
        unshown: own.map((p) => p.unshown),
        longFrames: results.map((r) => (r[kind]?.long ?? []).length),
      });
    } catch (e) { row[`${from}>${to}`].pageError = e.message.slice(0, 120); }
  }
  rows.push(row);
  console.log(JSON.stringify(row));
  writeFileSync(join(RESULTS, 'film', `${LABEL}-${MODE}.json`), JSON.stringify(rows, null, 1));
}
