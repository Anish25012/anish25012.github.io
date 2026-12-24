// How good is the camera? Films a page that shows a new picture on every refresh of the
// screen (a counter drawn as ten black or white bands) and reads the counter back from
// every filmed frame. Any refresh filmed twice, or not at all, is the camera's own error
// (or the browser's on a page with nothing to draw): the floor under film.mjs's results.
//   node scripts/perf/filmcal.mjs [--seconds 6] [--refresh 144]
import { chromium } from '@playwright/test';
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import ffmpeg from '../ffmpeg.mjs';
import { RESULTS, sleep } from './lib.mjs';

const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? fallback : process.argv[i + 1]; };
const SECONDS = Number(arg('seconds', 6));
const REFRESH = Number(arg('refresh', 144));
const BITS = 10;
const OUT = join(RESULTS, 'film');
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: false, args: ['--start-maximized'] });
const page = await (await browser.newContext({ viewport: null })).newPage();
await page.setContent(`<body style="margin:0;display:flex;height:100vh;background:#000">${'<i style="flex:1"></i>'.repeat(BITS)}</body>`);
await page.evaluate((bits) => {
  const bands = [...document.querySelectorAll('i')];
  const s = (window.cal = { n: 0, t: [], last: 0 });
  const tick = (now) => {
    s.n++;
    for (let b = 0; b < bits; b++) bands[b].style.background = (s.n >> b) & 1 ? '#fff' : '#000';
    if (s.last) s.t.push(now - s.last);
    s.last = now;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}, BITS);
await sleep(1500);
const quiet = await page.evaluate(() => { const t = window.cal.t.slice(-600); window.cal.t = []; return t; });
const file = join(OUT, 'calibration.mp4');
const child = spawn(ffmpeg, ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', `ddagrab=output_idx=0:framerate=${REFRESH}:draw_mouse=0,hwdownload,format=bgra`,
  '-t', String(SECONDS), '-c:v', 'h264_nvenc', '-preset', 'p1', '-rc', 'constqp', '-qp', '16', '-g', String(REFRESH), file], { stdio: ['ignore', 'ignore', 'inherit'] });
await new Promise((done) => child.on('exit', done));
const filmed = await page.evaluate(() => window.cal.t);
const geo = await page.evaluate(() => ({ screenX, screenY, outerWidth, outerHeight, innerWidth, innerHeight, dpr: devicePixelRatio, sw: screen.width, sh: screen.height }));
await browser.close();

// The middle band of the screen, one pixel per band of the counter.
const data = execFileSync(ffmpeg, ['-v', 'error', '-i', file, '-an', '-vf', `crop=iw:ih/3:0:ih/3,scale=${BITS}:1:flags=area,format=gray`, '-fps_mode', 'passthrough', '-f', 'rawvideo', '-'], { maxBuffer: 2 ** 30 });
const counts = [];
for (let i = 0; i + BITS <= data.length; i += BITS) { let n = 0; for (let b = 0; b < BITS; b++) if (data[i + b] > 127) n |= 1 << b; counts.push(n); }
// (The first frames are while the encoder starts.)
const steps = { twice: 0, missed1: 0, missedMore: 0, normal: 0 };
for (let i = 30; i < counts.length; i++) {
  const d = (counts[i] - counts[i - 1] + (1 << BITS)) % (1 << BITS);
  if (d === 0) steps.twice++; else if (d === 1) steps.normal++; else if (d === 2) steps.missed1++; else steps.missedMore++;
}
const late = (t) => ({ frames: t.length, over10ms: t.filter((x) => x > 10.4).length, over17ms: t.filter((x) => x > 17.4).length, worst: +Math.max(0, ...t).toFixed(1) });
console.log(JSON.stringify({ geo, filmFrames: counts.length, expected: SECONDS * REFRESH, steps, pageWhileQuiet: late(quiet), pageWhileFilmed: late(filmed) }));
