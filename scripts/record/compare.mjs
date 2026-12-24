// Films the page as a visitor sees it (the whole page, not just the scene), for
// side-by-side comparisons of the live version and recorded mode.
//   node scripts/record/compare.mjs --tag live --query "quality=full" --gpu high --scene opening|flight --mode day|night|split
// Writes perf-results/compare/<scene>-<mode>-<tag>.mp4. Then --join <scene>-<mode> stacks live over recorded.
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ffmpeg from '../ffmpeg.mjs';
import sharp from 'sharp';
import { RESULTS, serve, sleep } from '../perf/lib.mjs';

const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? fallback : process.argv[i + 1]; };
const OUT = join(RESULTS, 'compare');
mkdirSync(OUT, { recursive: true });
const W = 1600; const H = 800;

if (arg('join')) {
  const name = arg('join');
  const labels = [['live', 'Live 3D, full quality (drawn by the RTX 2060)'], ['recorded', 'Recorded mode (played on the Intel UHD 630)']];
  for (const [tag, text] of labels) {
    await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="36"><rect width="100%" height="100%" fill="#16121c"/><text x="12" y="25" fill="#fff" font-family="Segoe UI, Arial" font-size="20">${text}</text></svg>`)).png().toFile(join(OUT, `label-${tag}.png`));
  }
  execFileSync(ffmpeg, ['-y', '-hide_banner', '-loglevel', 'error',
    '-i', join(OUT, `${name}-live.mp4`), '-i', join(OUT, `${name}-recorded.mp4`), '-loop', '1', '-framerate', '60', '-i', join(OUT, 'label-live.png'), '-loop', '1', '-framerate', '60', '-i', join(OUT, 'label-recorded.png'),
    '-filter_complex', '[2][0][3][1]vstack=inputs=4:shortest=1,format=yuv420p', '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-r', '60', '-movflags', '+faststart', join(OUT, `${name}-side-by-side.mp4`)]);
  console.log(join(OUT, `${name}-side-by-side.mp4`));
  process.exit(0);
}

const tag = arg('tag', 'live'); const scene = arg('scene', 'flight'); const mode = arg('mode', 'day');
const server = await serve(0);
const browser = await chromium.launch({ channel: 'chrome', headless: false, args: ['--window-position=0,0', '--disable-renderer-backgrounding', ...(arg('gpu') === 'high' ? ['--force_high_performance_gpu'] : [])] });
const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
if (scene !== 'opening') await context.addInitScript((m) => { localStorage.setItem('aj-ink-seen', '1'); localStorage.setItem('aj-portfolio-mode', m); }, mode);
const page = await context.newPage();
const cdp = await context.newCDPSession(page);
const frames = [];
const dir = join(tmpdir(), 'portfolio-compare', `frames-${scene}-${mode}-${tag}`);
rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
cdp.on('Page.screencastFrame', (f) => {
  cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
  const file = join(dir, `${String(frames.length).padStart(5, '0')}.jpg`);
  writeFileSync(file, Buffer.from(f.data, 'base64'));
  frames.push({ file, at: f.metadata.timestamp });
});
const film = () => cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: W, maxHeight: H, everyNthFrame: 1 });
const url = `${server.url}/?${arg('query', 'quality=full')}`;
let from; let seconds;
if (scene === 'opening') {
  // A first visit: the split opening and the name's ink show, from the first moment.
  await page.goto('about:blank');
  await film();
  from = Date.now() / 1000;
  await page.goto(url);
  seconds = 16;
  await sleep(seconds * 1000);
} else {
  await page.goto(url);
  await page.waitForFunction(() => document.querySelector('[data-hero]')?.hasAttribute('data-ready'));
  await sleep(16000); // the live world loads and warms up
  await film();
  await sleep(2500);
  // (Timed in the page: the click itself lands later on a busier page.)
  await page.evaluate(() => addEventListener('click', () => { window.__clickAt = Date.now(); }, { capture: true, once: true }));
  await page.locator('[data-stop-bar] a[href="#stealth"]').click();
  from = (await page.evaluate(() => window.__clickAt)) / 1000 - 2;
  seconds = 8;
  await sleep(6500);
  if (process.argv.includes('--back')) { await page.keyboard.press('Home'); seconds = 11; await sleep(3000); }
}
await cdp.send('Page.stopScreencast');
const gpu = await page.evaluate(() => { const c = document.createElement('canvas').getContext('webgl2'); return c.getParameter(c.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL); });
await browser.close(); await server.close();
// Each frame is held until the next one arrived, so the film runs at the page's own pace.
const kept = frames.filter((f, i) => (frames[i + 1]?.at ?? Infinity) > from && f.at < from + seconds);
const list = kept.map((f, i) => `file '${f.file.replace(/\\/g, '/')}'\nduration ${Math.max(0.001, (Math.min(kept[i + 1]?.at ?? from + seconds, from + seconds) - Math.max(f.at, from))).toFixed(4)}`).join('\n');
writeFileSync(join(dir, 'list.txt'), `${list}\nfile '${kept.at(-1).file.replace(/\\/g, '/')}'\n`);
const out = join(OUT, `${scene}-${mode}-${tag}.mp4`);
execFileSync(ffmpeg, ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', join(dir, 'list.txt'), '-vf', `fps=60,scale=${W}:${H},format=yuv420p`, '-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-movflags', '+faststart', out]);
console.log(out, `${kept.length} frames filmed in ${seconds} s (${(kept.length / seconds).toFixed(0)} a second)`, gpu);
