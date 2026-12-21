// Where does the graphics card's time go? Frame rate at rest at every stop, for a list of
// render scales (the 3D picture drawn smaller and stretched to the same size on screen).
//
//   node scripts/perf/gpu.mjs --label try [--quality lite|full] [--scales 1,0.8,0.65,0.5] [--gpu high] [--mode day|night]
//
// Uses ?debug, which exposes the renderer and stops the site changing quality by itself.
// If the frame rate rises as the scale falls, the cost is per pixel (shading, post
// effects) and a smaller picture buys speed; if not, it is geometry or the page itself.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { RESULTS, STOPS, launch, openPage, round, serve, sleep } from './lib.mjs';

const args = Object.fromEntries(process.argv.slice(2).join(' ').split('--').filter(Boolean).map((a) => {
  const [k, ...v] = a.trim().split(/\s+/);
  return [k, v.join(' ') || true];
}));
const label = args.label ?? 'gpu';
const quality = args.quality ?? 'lite';
const scales = String(args.scales ?? '1,0.8,0.65,0.5').split(',').map(Number);
const mode = args.mode ?? 'day';
const profile = args.profile ?? 'desktop';

const server = await serve();
const browser = await launch('chromium', { gpu: args.gpu });
const { context, page } = await openPage(browser, 'chromium', profile);
page.setDefaultTimeout(120_000);
await context.addInitScript((m) => { localStorage.setItem('aj-portfolio-mode', m); localStorage.setItem('aj-ink-seen', '1'); }, mode);
await page.goto(`${server.url}/?debug&scale=1&quality=${quality}`);
await page.waitForFunction(() => window.world && document.querySelector('[data-stop][data-ready]:not([data-hero])'));
await sleep(2500);

/** Frames per second over two seconds at rest, from the page's own frame log. */
async function fps() {
  await sleep(1200);
  return page.evaluate(() => new Promise((done) => {
    const from = window.__perf.frames.length;
    setTimeout(() => {
      const gaps = [];
      for (let i = from + 1; i < window.__perf.frames.length; i += 2) gaps.push(window.__perf.frames[i]);
      gaps.sort((a, b) => a - b);
      done({ fps: Math.round(10000 / (gaps.reduce((s, g) => s + g, 0) / gaps.length)) / 10, p95: Math.round(gaps[Math.floor(gaps.length * 0.95)] * 10) / 10 });
    }, 2000);
  }));
}

const setScale = (scale) => page.evaluate((s) => {
  const { renderer, api } = window.hero;
  const box = renderer.domElement.getBoundingClientRect();
  api.setRenderScale(s);
  window.world.setSize(Math.round(box.width), Math.round(box.height));
}, scale);

const table = {};
const places = ['top', ...STOPS];
for (const place of places) {
  if (place !== 'top') {
    await page.keyboard.press('PageDown');
    await page.waitForFunction((id) => document.documentElement.dataset.stop === id && document.getElementById(id)?.hasAttribute('data-shown'), place);
    await sleep(3000);
  }
  table[place] = {};
  for (const scale of scales) {
    await setScale(scale);
    table[place][scale] = await fps();
  }
  await setScale(1);
  console.log(place.padEnd(22), scales.map((s) => `${s}: ${table[place][s].fps} fps (p95 ${table[place][s].p95})`).join('   '));
}
const info = await page.evaluate(() => ({ tier: document.querySelector('[data-hero]').dataset.tier, size: [innerWidth, innerHeight, devicePixelRatio] }));
await mkdir(join(RESULTS, label), { recursive: true });
await writeFile(join(RESULTS, label, `gpu-${quality}-${mode}${args.gpu ? '-' + args.gpu : ''}.json`), JSON.stringify({ info, scales, table }, null, 1));
console.log(JSON.stringify(info), round(0));
await browser.close();
await server.close();
