// Reads the films of allmoves.mjs and counts the moves with a visible skip: a hold of the
// filmed picture (60 ms or more, from holds.mjs) while the recorded clip's own pictures were
// changing. A flight eases in and out, and for that time the filmed part of the picture is
// still in the recording itself: that is not a skip, and is taken out by measuring the clip
// file the same way, over the same part of the picture.
//   node scripts/perf/judge.mjs [--mode day|night] [--label all] [--dist dist]
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { decode, difference } from './filmcheck.mjs';
import { RESULTS, ROOT } from './lib.mjs';

const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? fallback : process.argv[i + 1]; };
const MODE = arg('mode', 'day'); const LABEL = arg('label', 'all'); const DIST = arg('dist', 'dist');
const tracks = JSON.parse(readFileSync(resolve(ROOT, DIST, 'recorded', 'tracks.json'), 'utf8'));
const FPS = tracks.fps; const FRAME = 1000 / FPS; const SAME = 0.12; const MIN = 60;
// (The film's two views, in the 1920x960 recording shown cover-fitted in the test window.)
const CROPS = { corner: '20:630:614:316', book: '652:292:614:384' };

/** For each picture of the clip: is that part of it the same as in the picture before? */
function still(key, area) {
  const list = decode(resolve(ROOT, DIST, 'recorded', `${key}.mp4`), CROPS[area]);
  return list.map((f, i) => (i ? difference(f, list[i - 1]) < SAME : false));
}

/** The film's holds of one move, from holds.mjs's report: [start ms after the click, length ms]. */
function holdsOf(text, kind, n) {
  const line = text.split('\n').find((l) => l.startsWith(`${kind}-${n}:`));
  if (!line) return null;
  const list = /holds >= \d+ ms \(start ms x length ms\): ([^;]*);/.exec(line)?.[1] ?? '';
  return list.trim().split(/\s+/).filter(Boolean).map((h) => h.split('x').map(Number));
}

const rows = [];
for (let a = 0; a < 6; a++) for (let b = a + 1; b < 6; b++) {
  for (const [kind, from, to] of [['to', a, b], ['back', b, a]]) {
    const key = `${MODE}/m-${from}-${to}`;
    const views = to === 0 ? ['book', 'corner'] : ['corner'];
    const row = { move: `${from}>${to}`, key };
    for (const area of views) {
      const folder = join(RESULTS, 'film', `${LABEL}-${MODE}-${a}-${b}${area === 'book' ? '-book' : ''}`);
      const report = join(folder, `holds-${kind}.txt`);
      if (!existsSync(report) || !existsSync(join(folder, 'result.json'))) { row[area] = 'not filmed'; continue; }
      const text = readFileSync(report, 'utf8');
      const { results } = JSON.parse(readFileSync(join(folder, 'result.json'), 'utf8'));
      const same = still(key, area);
      const land = Math.round((tracks.lengths[key]?.landS ?? 2) * FPS);
      const out = { moves: 0, withSkip: 0, worstMs: 0, played: 0, startMs: [], unshownMax: 0, skips: [], under: [] };
      results.forEach((r, i) => {
        const page = r[kind]?.page; const holds = holdsOf(text, kind, i + 1);
        if (!holds) return;
        out.moves++;
        if (!page || page.from !== from || page.to !== to || page.kind === 'stalled') { out.withSkip++; out.skips.push(`${i + 1}: its clip did not play`); return; }
        out.played++; out.startMs.push(page.startMs); out.unshownMax = Math.max(out.unshownMax, page.unshown);
        // When the clip got under way is not in the film: the page's own figure counts from
        // the moment the clip was there to start, not from the click (a clip that is not
        // loaded ahead is waited for, 0.6 s at most), and the first pictures of a clip come
        // slowly. So the start that explains most is taken, one for the whole move, and
        // reported: a hold before the flight is under way is a later start, not a skip in it.
        let best = null;
        for (let lag = -20; lag <= 750; lag += 5) {
          const found = [];
          for (const [start, length] of holds) {
            const c0 = Math.ceil((start - page.startMs - lag) / FRAME); const c1 = Math.floor((start + length - page.startMs - lag) / FRAME);
            if (c1 < 1 || c0 >= land) continue; // before the clip was on show, or after the landing
            let moving = 0;
            for (let f = Math.max(1, c0 + 1); f <= Math.min(land, c1); f++) if (!same[f]) moving++;
            if (moving * FRAME >= MIN) found.push([start, length, Math.round(moving * FRAME)]);
          }
          const total = found.reduce((n, f) => n + f[2], 0);
          if (!best || total < best.total) best = { total, found, under: page.startMs + lag };
        }
        out.under.push(Math.max(0, best.under));
        if (best.found.length) { out.withSkip++; out.skips.push(`${i + 1}: ${best.found.map(([s, l, m]) => `at ${s} ms held ${l} ms (${m} ms of it the clip was moving)`).join(', ')}`); out.worstMs = Math.max(out.worstMs, ...best.found.map((f) => f[2])); }
      });
      out.under = out.under.length ? `${Math.min(...out.under)}-${Math.max(...out.under)}` : '';
      out.startMs = out.startMs.length ? `${Math.min(...out.startMs)}-${Math.max(...out.startMs)}` : '';
      row[area] = out;
    }
    rows.push(row);
    const say = (o) => (typeof o === 'string' ? o : `${o.withSkip} of ${o.moves} (worst ${o.worstMs} ms; clip played ${o.played}; under way ${o.under} ms after the click; most frames not shown ${o.unshownMax})`);
    console.log(`${row.move}: ${views.map((v) => `${v} ${say(row[v])}`).join(' | ')}`);
    for (const v of views) if (typeof row[v] !== 'string') for (const s of row[v].skips.slice(0, 3)) console.log(`      ${v} move ${s}`);
  }
}
writeFileSync(join(RESULTS, 'film', `judged-${LABEL}-${MODE}.json`), JSON.stringify(rows, null, 1));
