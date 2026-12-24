// Records the live scenes for "recorded" mode (src/recorded/), frame by frame on a stepped
// clock (clock.js), on the strong graphics card. The site's films are of the lighter
// version, the one built-in graphics draw live, at one and a half times the size:
//   --loop 6 --scale 1.5 --tier lite --grain 0.008,0.002 Every frame is a photograph
// of the page itself (the 3D picture, the cut's two halves, its slash, glow, ring and
// petals, and the wash over the grove), with the page's text and controls hidden: those
// stay live. What it records (plan.mjs has the list and the timings):
//   m-<from>-<to>   every move between two stations (0 the opening, 1 to 5 the stops),
//                   exactly as a click on the page plays it, then half a second at rest
//   hero, stop-<n>  what follows at rest, straight on from the move that leads there
// Looks: day, night, and split (the first visit's half-day, half-night opening, whose
// grove follows the system's light or dark setting: m-0-1-day, m-0-1-night and so on).
//
// The result is one near-lossless film a clip in <system temp>/portfolio-record/mezz/, saved
// as soon as that clip is done: a run that stops carries on where it was. encode.mjs makes
// the site's files from them. tracks.json (where the cut's halves are in every frame, how
// long each move is, where each stop's book stands) is brought up to date at the end.
//
//   node scripts/record/record.mjs [--looks day,night,split] [--only m-1-2,stop-2]
//     [--loop 8] [--list] [--force] [--keep] [--dist dist] [--out public/recorded]
//     [--mezz <folder>] [--scale 1.5] [--tier lite] [--grain 0.008,0.002]
//   --scale: the page is drawn this many times larger each way and photographed at that size
//     (encode.mjs scales it down: finer edges and detail than drawing at the final size).
//   --tier lite: the scene as built-in graphics draw it live (the far trees as cut-outs, no
//     soft focus on the distance, no light shafts or shadows), at full size all the same.
//   --grain: the film grain's strength (the scene's own is 0.022; the lighter version shows
//     about 0.008 on a laptop). Grain changes on every frame and costs the films their detail.
//     Two strengths, "day,night": the second is for the night grove, where grain shows most.
import { chromium } from '@playwright/test';
import { appendFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, serve, sleep } from '../perf/lib.mjs';
import { COLOR, FPS, IDS, MEZZ, WORK, arg, countFrames, flag, infoOf, mezzOf, planOf, readJson, recorded, run } from './plan.mjs';

const LOOKS = arg('looks', 'day,night,split').split(',');
const ONLY = arg('only', '')?.split(',').filter(Boolean) ?? [];
const LOOP = Math.round(Number(arg('loop', 8)) * FPS);
const OUT = arg('out', join(ROOT, 'public', 'recorded'));
const FORCE = flag('force');
const [W, H] = [1920, 960];
const SCALE = Number(arg('scale', 1));
const TIER = arg('tier', 'full');
/** One strength, or two: by day, by night (the grain shows far more in the dark). */
const GRAINS = arg('grain', null)?.split(',').map(Number) ?? null;
if (GRAINS?.some((g) => !(g >= 0 && g < 0.1))) throw new Error('--grain is a strength such as 0.008, or two: by day, by night.');
if (TIER !== 'full' && TIER !== 'lite') throw new Error('--tier is full or lite.');
/** Let the scene settle this long before the next move is recorded, and after getting to a stop off camera. */
const SETTLE = 2.5 * FPS;
const TRAVEL = 5 * FPS;
/** A single frame taking longer than this means the page or the browser is stuck. */
const STUCK_MS = 60000;
const LOG = join(WORK, 'record.log');
const TIMES = join(WORK, 'times.json');

mkdirSync(WORK, { recursive: true });
const say = (text) => { console.log(text); appendFileSync(LOG, `${new Date().toISOString()} ${text}\n`); };
const clock = (s) => `${Math.floor(s / 3600)}h${String(Math.floor(s / 60) % 60).padStart(2, '0')}m${String(Math.floor(s) % 60).padStart(2, '0')}s`;

// ---- what to record --------------------------------------------------------------------

const all = planOf(['day', 'night', 'split'], LOOP);
const byName = new Map(all.map((t) => [`${t.look}/${t.name}`, t]));
const known = new Set(all.flatMap((t) => [t.name, t.loop?.name]));
for (const name of ONLY) if (!known.has(name)) throw new Error(`No clip is called ${name}.`);
const wanted = (c) => LOOKS.includes(c.look) && (!ONLY.length || ONLY.includes(c.name));
/** Takes to do: a take is a move and, with `withLoop`, the loop that carries on from it. */
const jobs = new Map();
const add = (take, withLoop) => { const key = `${take.look}/${take.name}`; jobs.set(key, { take, withLoop: withLoop || !!jobs.get(key)?.withLoop }); };
for (const t of all) {
  const moveDue = wanted(t) && (FORCE || !recorded(t));
  const loopDue = !!t.loop && wanted(t.loop) && (FORCE || !recorded(t.loop));
  if (moveDue || loopDue) add(t, loopDue);
  // The recording it has to end on is needed too.
  const onto = moveDue && t.onto ? byName.get(`${t.onto.look}/${t.onto.name}`) : null;
  if (onto && !recorded(onto)) add(onto, false);
}
const todo = all.filter((t) => jobs.has(`${t.look}/${t.name}`)).map((t) => jobs.get(`${t.look}/${t.name}`));
const framesOf = ({ take, withLoop }) => take.frames + (withLoop ? take.loop.frames : 0);
const total = todo.reduce((n, j) => n + framesOf(j), 0);
/** Measured on earlier runs (everything included: loading, settling, encoding). */
const times = readJson(TIMES, { frames: 0, seconds: 0 });
const perFrame = () => (times.frames ? times.seconds / times.frames : 0.25);

if (flag('list')) {
  for (const j of todo) {
    const t = j.take;
    console.log(`${`${t.look}/${t.name}`.padEnd(20)} ${String(t.frames).padStart(4)} frames  camera there ${t.flightS.toFixed(2)} s, over ${t.landS.toFixed(3)} s, clip ${(t.frames / FPS).toFixed(2)} s`);
    if (j.withLoop) console.log(`${`${t.look}/${t.loop.name}`.padEnd(20)} ${String(t.loop.frames).padStart(4)} frames  loop ${t.loop.frames / FPS} s`);
  }
  const clips = todo.reduce((n, j) => n + 1 + (j.withLoop ? 1 : 0), 0);
  console.log(`\n${clips} clips, ${total} frames; about ${clock(total * perFrame())} at ${perFrame().toFixed(3)} s a frame${times.frames ? ` (measured over ${times.frames} frames)` : ' (a guess: nothing measured yet)'}`);
  const done = all.flatMap((t) => [t, t.loop]).filter((c) => c && recorded(c));
  const bytes = done.map((c) => readJson(infoOf(c)).bytes / c.frames);
  if (bytes.length) console.log(`films: about ${(total * bytes.reduce((a, b) => a + b, 0) / bytes.length / 1e9).toFixed(1)} GB (from the ${bytes.length} recorded so far)`);
  process.exit(0);
}

// ---- the page --------------------------------------------------------------------------

/** Everything that stays live in recorded mode is hidden from the photographs. */
const HIDDEN = [
  // (All that is laid over the page: the header, the bar, the day and night switch, every
  // stop, the petals that gather into the titles, the pointer's light. Not the opening's
  // picture, the wash over the grove, or the cut.)
  'body > :not(.hero):not(.world-veil)', '.stop-fade', '.stop-bar', '.site-header', '.site-switch', '.scroll-hint', '[data-ink-canvas]',
  '[data-hero] > :not(.hero__stage)',
  '.cut__half > :not(.cut__shot):not(.cut__edge)',
];
const HIDE = `
  ${HIDDEN.flatMap((s) => [s, `${s} *`]).join(', ')} { visibility: hidden !important; }
  html, body { cursor: none !important; }
`;

const inTime = (work, what) => {
  let timer;
  return Promise.race([work, new Promise((_, fail) => { timer = setTimeout(() => fail(new Error(`${what} took over ${STUCK_MS / 1000} s`)), STUCK_MS); })]).finally(() => clearTimeout(timer));
};

let browser = null;
async function launch() {
  browser = await chromium.launch({ channel: 'chrome', headless: false, args: ['--force_high_performance_gpu', '--window-position=0,0', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    // Every photograph waits for the whole picture to be drawn (no part of a moving layer left blank).
    '--run-all-compositor-stages-before-draw', '--disable-checker-imaging'] });
}

/** One visit to the page on the stepped clock. `scheme` is the system's light or dark setting. */
async function visit(look, scheme) {
  if (!browser?.isConnected()) await launch();
  const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: SCALE, colorScheme: scheme === 'night' ? 'dark' : 'light' });
  try {
    await context.addInitScript({ path: join(ROOT, 'scripts', 'record', 'clock.js') });
    await context.addInitScript((mode) => {
      localStorage.setItem('aj-ink-seen', '1');
      if (mode === 'split') localStorage.removeItem('aj-portfolio-mode'); else localStorage.setItem('aj-portfolio-mode', mode);
    }, look);
    const page = await context.newPage();
    page.setDefaultTimeout(180000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    // keeptrees: a tree that has been drawn in full stays so (see WorldOptions.keepTrees),
    // or it would change from its cut-out as the camera nears. The site keeps the last 24,
    // enough for the first stop only; the whole path needs them all, so that every clip
    // shows the same trees.
    let patched = 0; let grained = 0; let sized = 0;
    const GRAIN = GRAINS ? GRAINS[scheme === 'night' ? GRAINS.length - 1 : 0] : null;
    await page.route('**/*.js', async (route) => {
      const response = await route.fetch();
      let body = (await response.text()).replace(/(keeptrees[`'"]\)\s*\?\s*)24\b/g, (_, before) => { patched++; return `${before}999`; });
      // (The grain's strength is written twice: where it is made, and where it follows the picture's size.)
      if (GRAIN !== null) body = body.replace(/(uGrain[^;]{0,24}?)\.022\b/g, (_, before) => { grained++; return `${before}${Number(GRAIN)}`; });
      // (The lighter version never draws finer than the screen's own pixels: for a larger photograph it must.)
      if (TIER === 'lite' && SCALE > 1 && /index\.astro/.test(route.request().url())) body = body.replace(/maxPixelRatio:1,shadows:!1/g, () => { sized++; return `maxPixelRatio:${SCALE},shadows:!1`; });
      await route.fulfill({ response, body });
    });
    await page.goto(`${server.url}/?quality=${TIER}&debug&${TIER === 'full' ? 'keeptrees' : 'scale=1'}`);
    await page.waitForFunction(() => window.stageReady?.() && window.world);
    if (patched !== 1) throw new Error(`Expected to find the keeptrees setting once in the page's scripts, found it ${patched} times.`);
    if (GRAIN !== null && grained !== 2) throw new Error(`Expected to find the grain's strength twice in the page's scripts, found it ${grained} times.`);
    if (TIER === 'lite' && SCALE > 1 && sized !== 1) throw new Error(`Expected to find the lighter version's size limit once, found it ${sized} times.`);
    const drawn = await page.evaluate(() => { const c = document.querySelector('[data-hero-canvas]'); return [c.width, c.height]; });
    if (drawn[0] !== Math.round(W * SCALE) || drawn[1] !== Math.round(H * SCALE)) throw new Error(`The picture is drawn at ${drawn.join('x')}, not ${W * SCALE}x${H * SCALE}.`);
    const gpu = await page.evaluate(() => { const c = document.createElement('canvas').getContext('webgl2'); return c.getParameter(c.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL); });
    const state = await page.evaluate(() => ({ tier: document.querySelector('[data-hero]').dataset.tier, mode: document.querySelector('[data-hero]').dataset.mode }));
    say(`${look} (${scheme}): ${gpu}, ${state.tier}, ${state.mode}${GRAIN === null ? '' : `, grain ${GRAIN}`}`);
    if (!/nvidia|radeon|rtx|gtx/i.test(gpu) || state.tier !== TIER) throw new Error(`Not on the strong graphics card in the ${TIER} version.`);
    if (state.mode !== look) throw new Error(`The page is in ${state.mode} mode, not ${look}.`);
    await page.addStyleTag({ content: HIDE });
    await sleep(3000);
    await page.evaluate(() => window.__clock.take());
    await sleep(300);
    const devtools = await context.newCDPSession(page);

    /** Steps one frame; reports the cut's halves (for the live text) and the stops' anchors. */
    const step = () => inTime(page.evaluate((ms) => {
      window.__clock.step(ms);
      const out = { cut: null, line: null, anchors: {}, stage: document.documentElement.dataset.stage };
      const overlay = document.querySelector('.hero.cut:not([hidden])');
      if (overlay) {
        const at = (el) => { const cs = getComputedStyle(el); const m = new DOMMatrixReadOnly(cs.transform); return [m.m41, m.m42, m.m43, Number(cs.opacity)]; };
        const halves = [...overlay.querySelectorAll('.cut__half')];
        const shake = new DOMMatrixReadOnly(getComputedStyle(overlay.querySelector('.cut__stage')).transform);
        out.cut = [...at(halves[0]), ...at(halves[1]), shake.m41, shake.m42].map((v) => Math.round(v * 100) / 100);
        // The first two corners of a half's outline lie on the cut line.
        const points = halves[0].style.clipPath.match(/-?[\d.]+px/g).map(parseFloat);
        out.line = points.slice(0, 4);
      }
      const w = window.world; const box = document.querySelector('[data-hero-canvas]').getBoundingClientRect();
      if (out.stage !== 'hero') for (let s = 1; s <= 5; s++) {
        const a = w.anchor(s); if (!a) continue;
        const p = w.project(a.point);
        out.anchors[s] = [+(p.x / box.width).toFixed(4), +(p.y / box.height).toFixed(4), p.ahead ? 1 : 0, a.side];
      }
      return out;
    }, 1000 / FPS), 'A frame');
    // (The same picture, pixel for pixel, as page.screenshot(), in a third of the time.)
    const photograph = async () => Buffer.from((await inTime(devtools.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true }), 'A photograph')).data, 'base64');
    /** Steps and photographs `count` frames into `dir`; returns what step() reported for each. */
    const take = async (dir, count) => {
      rmSync(dir, { recursive: true, force: true });
      mkdirSync(dir, { recursive: true });
      const seen = [];
      for (let i = 0; i < count; i++) {
        const got = await step();
        seen.push(got);
        let shot = await photograph();
        // While the cut's layers are moving, take the photograph again until two agree.
        for (let tries = 0; got.cut && tries < 4; tries++) {
          const again = await photograph();
          const same = again.equals(shot);
          shot = again;
          if (same) break;
          if (tries === 3) say(`  unsettled frame ${i} in ${dir}`);
        }
        writeFileSync(join(dir, `${String(i).padStart(5, '0')}.png`), shot);
      }
      return seen;
    };
    const idle = async (count) => { for (let i = 0; i < count; i++) await step(); };
    /** Asks for a move just as a visitor does: a click on a name in the bar, or on the site's name. */
    const ask = (to) => page.evaluate((selector) => {
      const link = document.querySelector(selector);
      if (!link) throw new Error(`No ${selector} on the page.`);
      link.click();
    }, to === 0 ? 'a.site-header__name' : `[data-stop-bar] a[href="#${IDS[to]}"]`);

    const session = { key: `${look}/${scheme}`, at: 0, cameFrom: 1, errors, take, idle, ask, close: () => inTime(context.close(), 'Closing the page') };
    /** Gets to station `n` off camera, and lets it settle. */
    session.goTo = async (n) => {
      const go = async (to) => { await ask(to); await idle(TRAVEL); session.cameFrom = session.at; session.at = to; };
      // (The grove's camera waits where it was left: from the first stop it starts as on a first visit.)
      if (n === 0 && !(session.at === 0 && session.cameFrom === 1)) { if (session.at !== 1) await go(1); await go(0); }
      else if (session.at !== n) await go(n);
      else await idle(SETTLE);
    };
    await idle(30);
    // A rehearsal of the whole path, so every tree on it is already drawn in full.
    for (const n of [1, 2, 3, 4, 5, 1, 0]) { await ask(n); await idle(3 * FPS); }
    return session;
  } catch (error) {
    await context.close().catch(() => undefined);
    throw error;
  }
}

/** The halves' places, frame by frame, until the cut has gone. */
function moveTrack(seen) {
  const frames = seen.map((s) => s.cut);
  while (frames.length && !frames.at(-1)) frames.pop();
  // (Once a half has faded out there is nothing more for the text to follow.)
  while (frames.length > 1 && frames.at(-1)[3] === 0 && frames.at(-2)?.[3] === 0) frames.pop();
  return { line: seen.find((s) => s.line)?.line, frames };
}

/** The page did what plan.mjs says this move does, in the time it says. */
function check(t, seen) {
  const stage = t.to === 0 ? 'hero' : 'world';
  if (seen.at(-1).stage !== stage) throw new Error(`${t.name} ended in "${seen.at(-1).stage}", not "${stage}".`);
  if (t.from === 0 || t.to === 0) {
    const over = seen.findIndex((s) => s.stage === stage) + 1;
    if (Math.abs(over - t.flightS * FPS) > 2) throw new Error(`${t.name}: the page was done after ${over} frames, not ${t.flightS * FPS}: have the site's timings changed (plan.mjs)?`);
    if (!seen[Math.floor(t.flightS * FPS / 2)].cut) throw new Error(`${t.name}: the cut is missing.`);
  }
  if (t.to === 0) return null;
  const end = seen.at(-1).anchors[t.to];
  const off = (s) => Math.hypot(s.anchors[t.to][0] - end[0], s.anchors[t.to][1] - end[1]);
  const still = seen.length - [...seen].reverse().findIndex((s) => !s.anchors[t.to] || off(s) > 0.002);
  if (still > t.land + 2) throw new Error(`${t.name}: the camera was still moving at frame ${still}, after ${t.land}.`);
  if (still < t.flightS * FPS * 0.6) throw new Error(`${t.name}: the camera was at rest at frame ${still}: it did not fly.`);
  return still;
}

/** Saves a clip for good: its film, checked, then what is known about it. */
async function save(clip, dir, info) {
  const file = mezzOf(clip);
  const part = file.replace(/\.mp4$/, '.part.mp4');
  mkdirSync(join(file, '..'), { recursive: true });
  await run(['-framerate', String(FPS), '-i', join(dir, '%05d.png'), '-frames:v', String(clip.frames),
    '-vf', 'scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p',
    '-c:v', 'libx264', '-preset', 'fast', '-crf', '8', ...COLOR, '-an', part]);
  const got = await countFrames(part);
  if (got !== clip.frames) throw new Error(`${clip.name}: ${got} frames in the film, not ${clip.frames}.`);
  rmSync(infoOf(clip), { force: true });
  renameSync(part, file);
  writeFileSync(infoOf(clip), JSON.stringify({ look: clip.look, name: clip.name, kind: clip.kind, frames: clip.frames, bytes: statSync(file).size, ...info }));
  if (!flag('keep')) rmSync(dir, { recursive: true, force: true });
}

/** Everything recorded so far goes into tracks.json; what was there under other names stays. */
function writeTracks() {
  const file = join(OUT, 'tracks.json');
  const old = readJson(file, {});
  const tracks = { width: W, height: H, fps: FPS, moveS: 2, closeS: 0.9, perspective: 1600, origin: [0.5, 0.45], ...old, moves: { ...old.moves }, clips: { ...old.clips }, lengths: { ...old.lengths } };
  for (const look of ['day', 'night', 'split']) {
    const dir = join(MEZZ, look);
    if (!existsSync(dir)) continue;
    for (const name of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
      const c = readJson(join(dir, name));
      if (!c) continue;
      if (c.kind === 'loop') { if (c.anchor) tracks.clips[c.name] = { ...tracks.clips[c.name], anchor: c.anchor }; continue; }
      tracks.lengths[`${look}/${c.name}`] = { frames: c.frames, landS: c.landS, flightS: c.flightS, appearS: c.appearS };
      if (c.track) tracks.moves[`${look}/${c.name}`] = c.track;
    }
  }
  mkdirSync(OUT, { recursive: true });
  writeFileSync(`${file}.part`, JSON.stringify(tracks));
  renameSync(`${file}.part`, file);
}

// ---- the recording --------------------------------------------------------------------

const server = await serve(0, arg('dist', 'dist'));
const began = Date.now();
let doneFrames = 0;
const failed = [];
let session = null;
const leave = async () => { await session?.close().catch(() => undefined); session = null; };
say(`start: ${todo.length} takes, ${total} frames, about ${clock(total * perFrame())}`);

for (let i = 0; i < todo.length; i++) {
  const { take: t, withLoop } = todo[i];
  const label = `${t.look}/${t.name}${withLoop ? ` + ${t.loop.name}` : ''}`;
  const from = Date.now();
  let ok = false;
  for (let attempt = 1; attempt <= 2 && !ok; attempt++) {
    try {
      if (session?.key !== `${t.look}/${t.scheme}`) { await leave(); session = await visit(t.look, t.scheme); }
      const dir = join(WORK, 'frames', t.look);
      await session.goTo(t.from);
      await session.ask(t.to);
      const seen = await session.take(join(dir, t.name), t.frames);
      session.cameFrom = t.from; session.at = t.to;
      const rest = withLoop ? await session.take(join(dir, t.loop.name), t.loop.frames) : null;
      const still = check(t, seen);
      if (session.errors.length) throw new Error(`the page threw: ${session.errors.join(' | ')}`);
      if (still) say(`  ${t.name}: camera at rest from frame ${still} (it arrives at ${(t.flightS * FPS).toFixed(0)}; all over at ${t.land})`);
      await save(t, join(dir, t.name), { landS: t.landS, flightS: t.flightS, appearS: t.appearS, ...(t.from === 0 || t.to === 0 ? { track: moveTrack(seen) } : {}) });
      if (rest) await save(t.loop, join(dir, t.loop.name), t.to === 0 ? {} : { anchor: rest[0].anchors[t.to] });
      ok = true;
    } catch (error) {
      say(`  ${label}, attempt ${attempt}: ${error.message}`);
      await leave();
    }
  }
  const spent = (Date.now() - from) / 1000;
  doneFrames += framesOf(todo[i]);
  if (ok) {
    times.frames += framesOf(todo[i]); times.seconds += spent;
    writeFileSync(TIMES, JSON.stringify(times));
  } else failed.push(label);
  say(`${ok ? 'done  ' : 'FAILED'} ${i + 1}/${todo.length} ${label}: ${framesOf(todo[i])} frames, ${(spent / framesOf(todo[i])).toFixed(3)} s a frame; ${clock((Date.now() - began) / 1000)} gone, about ${clock((total - doneFrames) * perFrame())} left`);
}

await leave();
await browser?.close().catch(() => undefined);
await server.close();
writeTracks();
say(failed.length ? `finished with ${failed.length} FAILED: ${failed.join(', ')}` : 'finished, nothing failed');
process.exit(failed.length ? 1 : 0);
