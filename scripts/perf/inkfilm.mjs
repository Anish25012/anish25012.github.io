// Films the screen during a first visit (the name's ink show) in the normal installed
// Chrome and lists every time the picture stood still while the show was running. The
// page's own frame counter also counts the gap while the page loads, before anything shows.
//   node scripts/perf/inkfilm.mjs --label name [--query quality=recorded] [--dist dist] [--seconds 9]
import { chromium } from '@playwright/test';
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import ffmpeg from '../ffmpeg.mjs';
import { RESULTS, serve, sleep } from './lib.mjs';

const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? fallback : process.argv[i + 1]; };
const label = arg('label', 'ink');
const query = arg('query', 'quality=recorded');
const SECONDS = Number(arg('seconds', 9));
const REFRESH = Number(arg('refresh', 144));
const OUT = join(RESULTS, 'film');
mkdirSync(OUT, { recursive: true });
const server = await serve(0, arg('dist', 'dist'));
const browser = await chromium.launch({ channel: 'chrome', headless: false, args: ['--start-maximized', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
const context = await browser.newContext({ viewport: null });
const page = await context.newPage();
await page.goto('about:blank');
await sleep(1500);
const geo = await page.evaluate(() => ({ x: Math.max(0, window.screenX), y: Math.max(0, window.screenY) + (outerHeight - innerHeight), w: innerWidth, h: innerHeight, dpr: devicePixelRatio }));
const file = join(OUT, `ink-${label}.mp4`);
const child = spawn(ffmpeg, ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', `ddagrab=output_idx=0:framerate=${REFRESH}:draw_mouse=0,hwdownload,format=bgra`,
  '-t', String(SECONDS + 1.5), '-c:v', 'h264_nvenc', '-preset', 'p1', '-rc', 'constqp', '-qp', '16', '-g', String(REFRESH), file], { stdio: ['ignore', 'ignore', 'inherit'] });
const filmed = new Promise((done) => child.on('exit', done));
await sleep(1200);
await page.goto(`${server.url}/?${query}`);
await filmed;
await browser.close(); await server.close();

// The name and the text: the left half of the page, its middle band.
const crop = [geo.x + geo.w * 0.03, geo.y + geo.h * 0.2, geo.w * 0.5, geo.h * 0.5].map((v) => Math.round(v * geo.dpr / 2) * 2);
const data = execFileSync(ffmpeg, ['-v', 'error', '-i', file, '-an', '-vf', `crop=${crop[2]}:${crop[3]}:${crop[0]}:${crop[1]},scale=160:90:flags=area,format=gray`, '-fps_mode', 'passthrough', '-f', 'rawvideo', '-'], { maxBuffer: 2 ** 31 - 1 });
const n = 160 * 90; const d = [0];
for (let f = 1; f * n + n <= data.length; f++) { let s = 0; for (let i = 0; i < n; i++) s += Math.abs(data[f * n + i] - data[(f - 1) * n + i]); d.push(s / n); }
// The show runs from the first change after the page appears to the last sizeable change.
const first = d.findIndex((v) => v > 0.5);
let last = d.length - 1; while (last > first && d[last] < 0.25) last--;
const holds = []; let run = 0;
for (let i = first + 1; i <= last; i++) {
  if (d[i] < 0.02) run++; else { if (run >= 5) holds.push({ atMs: Math.round((i - run - first) * 1000 / REFRESH), ms: Math.round(run * 1000 / REFRESH) }); run = 0; }
}
console.log(JSON.stringify({ label, file, showMs: Math.round((last - first) * 1000 / REFRESH), longestMs: Math.max(0, ...holds.map((h) => h.ms)), holdsOver35ms: holds.length, holds: holds.sort((a, b) => b.ms - a.ms).slice(0, 12) }));
