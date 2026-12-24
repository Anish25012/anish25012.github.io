// Films the actual screen while the first move (opening to Stealth) and the way back play
// in the normal installed Chrome, maximised, on the built-in graphics, and checks the film
// refresh by refresh: the page's own frame counter cannot see a video frame that was
// skipped, shown twice or played fast.
//
// The screen is captured at its own refresh rate with ffmpeg's desktop grab and encoded on
// the NVIDIA card. One film runs through all the moves, so the camera is steady while it
// counts (its first three seconds are not: filmcal.mjs).
//
// The camera sees whatever is in front, so the test browser must be: the script waits
// until the keyboard and mouse have been idle (--idle seconds, default 45), brings the
// browser forward, films, and brings back the window that was in front. A move during
// which somebody used the computer, or another window came forward, is filmed again.
//
//   node scripts/perf/film.mjs --label after [--query quality=recorded] [--dist dist] [--moves 10]
//        [--mode day|night|split] [--scheme light|dark] [--refresh 144] [--idle 45] [--wait 3600]
//        [--now] [--no-film] [--keep]
// Writes perf-results/film/<label>/: to-N.mp4 and back-N.mp4 (the first two moves and any
// with a fault; all with --keep), result.json. A line a move:
//   freeze    while the picture should be moving: the longest the screen held one picture,
//             and how often for 5 refreshes or more;
//   clip      (recorded mode) every refresh matched to a frame of the clip: frames that
//             never showed, frames held 5 refreshes or more, frames one refresh late, the
//             speed (see filmcheck.mjs);
//   page      what the page itself counted (frames given to the screen, frames left out).
import { chromium } from '@playwright/test';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import ffmpeg from '../ffmpeg.mjs';
import { desk } from './desk.mjs';
import { checkFilm, decode, difference } from './filmcheck.mjs';
import { RESULTS, ROOT, serve, sleep } from './lib.mjs';

const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? fallback : process.argv[i + 1]; };
const flag = (name) => process.argv.includes(`--${name}`);
const label = arg('label', 'film');
const query = arg('query', 'quality=recorded');
const dist = arg('dist', 'dist');
const MOVES = Number(arg('moves', 10));
const MODE = arg('mode', 'day');
const SCHEME = arg('scheme', 'light');
const REFRESH = Number(arg('refresh', 144));
const IDLE = Number(arg('idle', 45)) * 1000;
const WAIT = Number(arg('wait', 3600)) * 1000;
const FILM = !flag('no-film');
const OUT = join(RESULTS, 'film', label);
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
/** After a click: the move, the stop appearing and its book opening (s); and the way back. */
const SPAN = { to: 4.2, back: 3.2 };
const LEAD = 1.0;

const d = desk();
const deadline = Date.now() + WAIT;
/** Waits until nobody has touched the keyboard or mouse for `ms`. */
async function quiet(ms) {
  let told = 0;
  for (;;) {
    const look = await d.look();
    if (flag('now') || look.idleMs >= ms) return look;
    if (Date.now() > deadline) { console.log('The screen was never free: nothing filmed.'); d.close(); process.exit(3); }
    if (Date.now() - told > 120000) { told = Date.now(); console.log(`waiting for the keyboard and mouse to be idle for ${ms / 1000} s...`); }
    await sleep(1000);
  }
}
const before = await quiet(IDLE);

const server = await serve(0, dist);
const browser = await chromium.launch({
  channel: 'chrome', headless: false,
  args: ['--start-maximized', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    ...(flag('gpu-high') ? ['--force_high_performance_gpu'] : []),
    // The desktop grab cannot see a video that Chrome hands to the screen as a hardware
    // overlay (the film shows a stale picture): --no-overlay has Chrome draw the video into
    // its own window instead. That is a little more work for the graphics card than a
    // visitor's Chrome does, so a film made this way errs on the strict side.
    ...(flag('no-overlay') ? ['--disable-direct-composition-video-overlays'] : []),
    ...(arg('chrome', '') ? arg('chrome', '').split(',') : [])],
});
const context = await browser.newContext({ viewport: null, colorScheme: SCHEME });
await context.addInitScript((mode) => {
  localStorage.setItem('aj-ink-seen', '1');
  if (mode === 'split') localStorage.removeItem('aj-portfolio-mode'); else localStorage.setItem('aj-portfolio-mode', mode);
}, MODE);
const page = await context.newPage();
page.setDefaultTimeout(120000);
const system = await (await browser.newBrowserCDPSession()).send('SystemInfo.getProcessInfo').catch(() => ({ processInfo: [] }));
const browserPid = system.processInfo.find((p) => p.type === 'browser')?.id ?? 0;
await page.goto(`${server.url}/?${query}${query ? '&' : ''}debug`);
await page.waitForSelector('html[data-stops]');
await page.waitForFunction(() => document.querySelector('[data-hero]')?.hasAttribute('data-ready'));
// Ready for the first move (both stages expose this with ?debug), then a settled moment.
await page.waitForFunction(() => window.stageReady?.() ?? true, null, { timeout: 60000 }).catch(() => undefined);
await sleep(4000);
const geo = await page.evaluate(() => {
  const c = document.createElement('canvas').getContext('webgl2');
  const ext = c?.getExtension('WEBGL_debug_renderer_info');
  const edge = Math.round((outerWidth - innerWidth) / 2);
  return {
    x: screenX + edge, y: screenY + (outerHeight - innerHeight) - edge,
    w: innerWidth, h: innerHeight, dpr: devicePixelRatio, tier: document.querySelector('[data-hero]').dataset.tier,
    gpu: ext ? c.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '', refresh: 0,
  };
});
geo.refresh = await page.evaluate(() => new Promise((done) => {
  const t = []; const tick = (now) => { t.push(now); if (t.length < 40) requestAnimationFrame(tick); else done(Math.round(1000 * (t.length - 1) / (t.at(-1) - t[0]))); };
  requestAnimationFrame(tick);
}));
console.log(JSON.stringify({ ...geo, browserPid }));

/** The browser in front, and nobody at the keyboard or mouse: waits for both. */
async function takeScreen() {
  for (;;) {
    const look = await d.look();
    if (look.frontPid === browserPid && (flag('now') || look.idleMs >= 3000)) return;
    await quiet(look.frontPid === browserPid ? 3000 : IDLE);
    if ((await d.look()).frontPid !== browserPid) { await d.front(browserPid); await sleep(2500); }
  }
}

const even = (v) => Math.round(v * geo.dpr / 2) * 2;
const REGION = !flag('region') ? null : arg('area', 'corner') === 'book'
  ? { x: even(geo.x + geo.w * 0.34), y: even(geo.y + geo.h * 0.3), w: even(geo.w * 0.32), h: even(geo.h * 0.4) }
  : { x: even(geo.x + geo.w * 0.01), y: even(geo.y + geo.h * 0.66), w: even(geo.w * 0.32), h: even(geo.h * 0.33) };
// ---- the camera ---------------------------------------------------------------------

let camera = null;
/** Where the film is now (s): from ffmpeg's own progress reports. */
const clock = { wall: 0, film: 0 };
const filmNow = () => clock.film + (performance.now() - clock.wall) / 1000;
const whole = join(OUT, 'film.mp4');
async function startCamera() {
  camera = spawn(ffmpeg, ['-y', '-hide_banner', '-loglevel', 'error', '-progress', 'pipe:1', '-stats_period', '0.1', '-f', 'lavfi',
    '-i', `ddagrab=output_idx=0:framerate=${REFRESH}:draw_mouse=0${REGION ? `:offset_x=${REGION.x}:offset_y=${REGION.y}:video_size=${REGION.w}x${REGION.h}` : ''},hwdownload,format=bgra`,
    '-c:v', 'h264_nvenc', '-preset', 'p1', '-rc', 'constqp', '-qp', '16', '-g', String(Math.round(REFRESH / 2)), whole], { stdio: ['pipe', 'pipe', 'inherit'] });
  camera.stdout.on('data', (chunk) => {
    const found = /out_time_us=(\d+)/.exec(String(chunk));
    if (found) { clock.wall = performance.now(); clock.film = Number(found[1]) / 1e6; }
  });
  camera.done = new Promise((done) => camera.on('exit', done));
  // (Its first seconds repeat one picture while the encoder starts and catches up.)
  await sleep(4500);
}
async function stopCamera() {
  if (!camera) return;
  camera.stdin.write('q');
  await camera.done;
  camera = null;
}

// ---- the moves ------------------------------------------------------------------------

// --from <stop id or top> --to <stop id>: the move filmed ("to"), and its way back ("back"). Default: the opening to Stealth.
const FROM = arg('from', 'top');
const TO = arg('to', 'stealth');
const bar = page.locator(`[data-stop-bar] a[href="#${TO}"]`);
const home = FROM === 'top' ? null : page.locator(`[data-stop-bar] a[href="#${FROM}"]`);
if (home) {
  // Get to the stop the move starts from, and let it settle (its book opened, the next clips fetched).
  await home.click();
  await page.waitForFunction((id) => document.documentElement.dataset.at === id || document.documentElement.dataset.stop === id, FROM, { timeout: 30000 });
  await sleep(7000);
}
const taken = [];
let tries = 0;
let disturbed = 0;
await takeScreen();
if (FILM) await startCamera();
while (taken.length < MOVES && tries < MOVES * 3) {
  tries++;
  await takeScreen();
  const row = { move: taken.length + 1 };
  let ok = true;
  for (const kind of ['to', 'back']) {
    const began = performance.now();
    await sleep(LEAD * 1000);
    const at = FILM ? filmNow() : 0;
    await page.evaluate(() => {
      window.__raf = []; window.__on = true; window.__clickAt = null;
      const tick = (now) => { window.__raf.push(now); if (window.__on) requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
      const mark = (e) => { window.__clickAt ??= e.timeStamp; };
      addEventListener('click', mark, { capture: true, once: true }); addEventListener('keydown', mark, { capture: true, once: true });
    });
    if (kind === 'to') await bar.click(); else if (home) await home.click(); else await page.keyboard.press('Home');
    await sleep(SPAN[kind] * 1000);
    const drawn = await page.evaluate(([a, b]) => {
      window.__on = false;
      const t = window.__raf.filter((now) => now >= window.__clickAt + a && now <= window.__clickAt + b);
      const gaps = t.slice(1).map((now, i) => now - t[i]);
      window.__long = t.slice(1).map((now, i) => [Math.round(t[i] - window.__clickAt), Math.round(now - t[i])]).filter(([, d]) => d >= 40);
      return { frames: t.length, fps: +(1000 * (t.length - 1) / (b - a)).toFixed(1), longestMs: +Math.max(0, ...gaps).toFixed(1), over50: gaps.filter((g) => g >= 50).length, over100: gaps.filter((g) => g >= 100).length };
    }, kind === 'to' ? arg('win', '450,1650').split(',').map(Number) : [100, 800]);
    const look = await d.look();
    if (!flag('now') && (look.frontPid !== browserPid || look.idleMs < performance.now() - began)) ok = false;
    row[kind] = { at, drawn, page: await page.evaluate(() => window.recordedMoves?.at(-1) ?? null), long: await page.evaluate(() => window.__long ?? null) };
    if (!ok && kind === 'to') { await page.keyboard.press('Home'); await sleep(SPAN.back * 1000); break; }
  }
  if (ok) taken.push(row); else { disturbed++; console.log('(somebody used the computer during that move: filming it again)'); }
}
await stopCamera();
await browser.close();
await server.close();
if (before.frontPid !== browserPid) await d.restore(before.frontWindow);
d.close();

// ---- reading the film -----------------------------------------------------------------

// The parts of the page that are compared: clear of the opening's text, the bar, the
// stop's title and its book (which the clip does not have).
const part = (x, y, w, h) => {
  const px = (v) => Math.round(v * geo.dpr / 2) * 2;
  const box = { x: geo.w * x, y: geo.h * y, w: geo.w * w, h: geo.h * h };
  return {
    film: `${px(geo.x + box.x)}:${px(geo.y + box.y)}:${px(box.w)}:${px(box.h)}`,
    /** The same part in a clip's own pixels (the clip covers the page, centred). */
    clip(cw, ch) {
      const k = Math.max(geo.w / cw, geo.h / ch);
      const ox = (geo.w - cw * k) / 2; const oy = (geo.h - ch * k) / 2;
      return [(box.x - ox) / k, (box.y - oy) / k, box.w / k, box.h / k].map((v) => Math.round(v / 2) * 2).join(':');
    },
  };
};
const PARTS = { corner: part(0.01, 0.66, 0.32, 0.33), page: part(0, 0, 1, 1) };
if (REGION) { PARTS.corner.film = `0:0:${REGION.w}:${REGION.h}`; PARTS.page.film = PARTS.corner.film; }

/**
 * The longest time the screen held one picture while the move should have been in motion
 * (0.45 to 1.65 s after the click on the way out: the cut's beat of stillness is meant;
 * 0.1 to 0.8 s on the way back), and how long after the click the screen first changed.
 */
function freezes(file, from, seconds, kind) {
  const list = decode(file, PARTS.corner.film, { from, seconds });
  const change = list.map((f, i) => (i ? difference(f, list[i - 1]) : 0));
  const whole = decode(file, PARTS.page.film, { from, seconds });
  const click = Math.round(LEAD * REFRESH);
  let first = -1;
  for (let i = click - 7; i < whole.length && first < 0; i++) if (i > 0 && difference(whole[i], whole[i - 1]) > 1.2) first = i;
  const a = click + Math.round((kind === 'to' ? 0.45 : 0.1) * REFRESH);
  const b = Math.min(list.length - 1, click + Math.round((kind === 'to' ? 1.65 : 0.8) * REFRESH));
  let run = 1; let longest = 1; let long = 0; let pictures = 1;
  for (let i = a + 1; i <= b; i++) {
    // (The same picture again: the encoder's noise between two captures of one frame is far below this.)
    if (change[i] < 0.12) run++; else { if (run >= 5) long++; run = 1; pictures++; }
    longest = Math.max(longest, run);
  }
  if (run >= 5) long++;
  return { startMs: first < 0 ? null : Math.round((first - click) * 1000 / REFRESH), longestMs: +(longest * 1000 / REFRESH).toFixed(1), holds5: long, shownFps: +(pictures / ((b - a) / REFRESH)).toFixed(1) };
}

const clipFile = (kind) => {
  if (!/quality=recorded/.test(query)) return null;
  // (Frame-by-frame matching knows the opening-to-Stealth clips only; other moves are judged by holds.mjs.)
  if (FROM !== 'top' || TO !== 'stealth') return null;
  const key = MODE === 'split' ? `split/${kind}-1-${SCHEME === 'dark' ? 'night' : 'day'}` : `${MODE}/${kind}-1`;
  const file = resolve(ROOT, dist, 'recorded', `${key}.mp4`);
  return existsSync(file) ? file : null;
};
/** The clip frames that are judged: from where the halves are clearly parting to the landing; the slide home once the halves show. */
const JUDGED = { to: [26, 119], back: [8, 53] };

const results = [];
for (const row of taken) {
  const out = { move: row.move };
  for (const kind of ['to', 'back']) {
    const from = Math.max(0, row[kind].at - LEAD);
    const seconds = LEAD + SPAN[kind];
    const got = { drawn: row[kind].drawn, page: row[kind].page, long: row[kind].long };
    if (FILM) {
      got.freeze = freezes(whole, from, seconds, kind);
      const clip = clipFile(kind);
      if (clip) {
        try {
          const c = await checkFilm({ film: whole, from, seconds, clip, filmCrop: PARTS.corner.film, clipCrop: PARTS.corner.clip(1920, 960), refresh: REFRESH, first: JUDGED[kind][0], last: JUDGED[kind][1] });
          got.clip = { skipped: c.skipped, holds: c.holds.map((h) => `${h.index}x${h.refreshes}`), late: c.late, worstHoldMs: +c.worstHoldMs.toFixed(1), speed: +c.speed.toFixed(3), maxSpeed: +c.maxSpeed.toFixed(2), shown: c.shown, from: c.firstIndex, to: c.lastIndex, score: +c.meanScore.toFixed(2), clean: c.clean, runs: c.runs };
        } catch (e) { got.clip = { error: e.message }; }
      }
      got.fault = got.clip ? !got.clip.clean || got.freeze.holds5 > 0 : got.freeze.holds5 > 0;
      if (flag('keep') || row.move <= 2 || got.fault) {
        execFileSync(ffmpeg, ['-y', '-v', 'error', '-ss', String(from), '-t', String(seconds), '-i', whole, '-c', 'copy', join(OUT, `${kind}-${row.move}.mp4`)]);
      }
    }
    out[kind] = got;
    const { runs, ...shown } = got.clip ?? {};
    console.log(row.move, kind, JSON.stringify({ ...got, clip: got.clip ? shown : undefined }));
  }
  results.push(out);
}
const worst = (kind, pick) => Math.max(0, ...results.map((r) => pick(r[kind]) ?? 0));
const summary = {
  label, query, mode: MODE, scheme: SCHEME, geo, moves: results.length, filmedAgain: disturbed,
  ...(FILM ? {
    toWithFault: results.filter((r) => r.to.fault).length,
    backWithFault: results.filter((r) => r.back.fault).length,
    toLongestFreezeMs: worst('to', (m) => m.freeze?.longestMs),
    backLongestFreezeMs: worst('back', (m) => m.freeze?.longestMs),
    toLateFrames: results.reduce((n, r) => n + (r.to.clip?.late ?? 0), 0),
  } : {}),
  pageMissed: results.reduce((n, r) => n + (r.to.page?.missed ?? 0) + (r.back.page?.missed ?? 0), 0),
};
console.log(JSON.stringify(summary));
writeFileSync(join(OUT, 'result.json'), JSON.stringify({ summary, results }, null, 1));
if (!flag('keep')) rmSync(whole, { force: true });
process.exit(results.length < MOVES ? 4 : 0);
