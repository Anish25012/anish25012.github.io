// Films what the screen really showed (the compositor's presented frames, over CDP) while
// the site loads, for two or more builds, and writes them side by side as one clip.
// Usage: node scripts/perf/clip.mjs --label look --variants "before=quality=lite@perf-results/dist-baseline,after=quality=lite"
//        [--seconds 14] [--mode day] [--fps 60] [--width 720]
// Out:   perf-results/<label>/clips/<a>-vs-<b>.webm, and per variant the gaps between
//        presented frames during the ink show (the honest measure of how smooth it looked).
import { spawn } from 'node:child_process';
import { mkdirSync, readdirSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import sharp from 'sharp';
import { RESULTS, ROOT, launch, openPage, serve, sleep } from './lib.mjs';

const args = Object.fromEntries(process.argv.slice(2).join(' ').split(/\s*--/).filter(Boolean).map((a) => {
  const i = a.indexOf(' ');
  return i < 0 ? [a, true] : [a.slice(0, i), a.slice(i + 1).trim().replace(/^"|"$/g, '')];
}));
const label = args.label || 'clip';
const seconds = Number(args.seconds || 14);
const fps = Number(args.fps || 60);
const width = Number(args.width || 720);
const mode = args.mode || 'day';
const variants = String(args.variants).split(',').map((v) => {
  const [name, rest = ''] = v.split(/=(.*)/s);
  const [query, dist] = rest.split('@');
  return { name, query, dist: dist ? resolve(ROOT, dist) : undefined };
});
const out = join(RESULTS, label, 'clips');
mkdirSync(out, { recursive: true });

async function film(variant) {
  const server = await serve(0, variant.dist);
  const browser = await launch('chromium');
  const { context, page } = await openPage(browser, 'chromium', 'desktop');
  await context.addInitScript((m) => { localStorage.setItem('aj-portfolio-mode', m); }, mode);
  const cdp = await context.newCDPSession(page);
  const frames = [];
  cdp.on('Page.screencastFrame', (f) => {
    frames.push({ at: f.metadata.timestamp * 1000, data: Buffer.from(f.data, 'base64') });
    cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
  });
  await page.goto('about:blank');
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 80, maxWidth: width, everyNthFrame: 1 });
  const wall0 = Date.now();
  await page.goto(`${server.url}/?${variant.query}`);
  const origin = await page.evaluate(() => performance.timeOrigin);
  const stamp = (fn) => page.waitForFunction(fn, null, { timeout: seconds * 1000, polling: 'raf' })
    .then(() => page.evaluate(() => performance.timeOrigin + performance.now())).catch(() => null);
  const [inkStart, inkDone, ready] = await Promise.all([
    stamp(() => document.documentElement.dataset.ink === 'playing'),
    stamp(() => document.documentElement.dataset.ink === 'done'),
    stamp(() => document.querySelector('[data-hero]')?.hasAttribute('data-ready')),
  ]);
  await sleep(Math.max(0, seconds * 1000 - (Date.now() - wall0)));
  await cdp.send('Page.stopScreencast');
  await browser.close();
  await server.close();
  const rel = (t) => (t == null ? null : Math.round(t - origin));
  const during = frames.filter((f) => inkStart && inkDone && f.at >= inkStart && f.at <= inkDone);
  const gaps = during.slice(1).map((f, i) => f.at - during[i].at).sort((a, b) => a - b);
  const stats = {
    variant: variant.name, inkStart: rel(inkStart), inkDone: rel(inkDone), ready: rel(ready),
    shownDuringInk: during.length,
    fpsDuringInk: gaps.length ? Math.round((during.length - 1) / ((during.at(-1).at - during[0].at) / 1000) * 10) / 10 : null,
    worstGap: Math.round(gaps.at(-1) ?? 0), p95Gap: Math.round(gaps[Math.floor(gaps.length * 0.95)] ?? 0),
    gapsOver100: gaps.filter((g) => g > 100).length,
  };
  console.log(JSON.stringify(stats));
  return { ...variant, frames: frames.map((f) => ({ at: f.at - origin, data: f.data })), stats };
}

const films = [];
for (const v of variants) films.push(await film(v));

// One clip, the variants side by side on the same clock (time since navigation).
const ffmpegDir = join(homedir(), 'AppData', 'Local', 'ms-playwright');
const ffmpegFolder = existsSync(ffmpegDir) ? readdirSync(ffmpegDir).find((d) => d.startsWith('ffmpeg')) : null;
if (!ffmpegFolder) { console.log('no ffmpeg from Playwright: clip not written'); process.exit(0); }
const ffmpeg = join(ffmpegDir, ffmpegFolder, readdirSync(join(ffmpegDir, ffmpegFolder)).find((f) => f.startsWith('ffmpeg')));
const meta = await sharp(films[0].frames[0].data).metadata();
const W = meta.width, H = meta.height, BAR = 36;
const file = join(out, `${films.map((f) => f.name).join('-vs-')}.webm`);
const enc = spawn(ffmpeg, ['-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-r', String(fps), '-i', 'pipe:0', '-y', '-an',
  '-c:v', 'libvpx-vp9', '-crf', '28', '-b:v', '0', '-deadline', 'realtime', '-cpu-used', '6', '-pix_fmt', 'yuv420p', '-r', String(fps), file], { stdio: ['pipe', 'inherit', 'inherit'] });
enc.stdin.on('error', (e) => { console.log('encoder: ' + e.message); process.exit(1); });
const caption = (text) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${BAR}"><rect width="100%" height="100%" fill="#14101c"/><text x="12" y="24" font-family="Segoe UI, sans-serif" font-size="17" fill="#f3e9dc">${text}</text></svg>`);
const cursor = films.map(() => 0);
let last = null, lastKey = '';
for (let n = 0; n < seconds * fps; n++) {
  const t = (n / fps) * 1000;
  films.forEach((f, i) => { while (cursor[i] + 1 < f.frames.length && f.frames[cursor[i] + 1].at <= t) cursor[i]++; });
  const tenth = Math.floor(t / 100);
  const key = cursor.join(',') + ':' + tenth;
  if (key !== lastKey) {
    lastKey = key;
    const parts = [];
    films.forEach((f, i) => {
      const shown = f.frames[cursor[i]].at <= t;
      parts.push({ input: caption(`${f.name} · ${(t / 1000).toFixed(1)} s`), left: i * W, top: 0 });
      if (shown) parts.push({ input: f.frames[cursor[i]].data, left: i * W, top: BAR });
    });
    last = await sharp({ create: { width: W * films.length, height: H + BAR + ((H + BAR) % 2), channels: 3, background: '#000' } })
      .composite(parts).jpeg({ quality: 88 }).toBuffer();
  }
  if (!enc.stdin.write(last)) await new Promise((r) => enc.stdin.once('drain', r));
}
enc.stdin.end();
await new Promise((r) => enc.on('close', r));
console.log(`clip: ${file}`);
