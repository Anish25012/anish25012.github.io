// How the site feels in the normal installed Chrome, maximised, on the built-in graphics:
// frame times (median, 95th percentile, worst) for the opening, a flight, a book stop and
// a page turn, and where the time goes (script, style and layout, paint, the graphics
// process).
//   node scripts/perf/feel.mjs [--query "quality=lite"] [--dist folder] [--css "rule"] [--label name] [--trace]
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { RESULTS, serve, sleep } from './lib.mjs';

const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? fallback : process.argv[i + 1]; };
const query = arg('query', '');
const label = arg('label', 'feel');
const css = arg('css', '');
const trace = process.argv.includes('--trace');
const server = await serve(0, arg('dist', undefined));
const browser = await chromium.launch({
  channel: 'chrome', headless: false,
  args: ['--start-maximized', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    ...(process.argv.includes('--gpu-high') ? ['--force_high_performance_gpu'] : [])],
});
const context = await browser.newContext({ viewport: null });
await context.addInitScript(() => {
  const f = (window.__feel = { on: false, t: [], last: 0 });
  const tick = (now) => { if (f.on) { if (f.last) f.t.push(now - f.last); f.last = now; } requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
});
const page = await context.newPage();
page.setDefaultTimeout(120000);
const session = await browser.newBrowserCDPSession();
const stats = (t) => {
  const s = [...t].sort((a, b) => a - b); const q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))] ?? 0;
  const total = t.reduce((a, b) => a + b, 0);
  return { frames: t.length, fps: +(1000 * t.length / total).toFixed(1), median: +q(0.5).toFixed(1), p95: +q(0.95).toFixed(1), worst: +(s.at(-1) ?? 0).toFixed(1), over50: t.filter((x) => x > 50).length, over20pct: +(100 * t.filter((x) => x > 20).length / Math.max(1, t.length)).toFixed(0) };
};
const start = async () => {
  if (trace) await session.send('Tracing.start', { transferMode: 'ReturnAsStream', traceConfig: { includedCategories: ['toplevel', 'devtools.timeline', 'gpu', 'viz', 'cc', 'v8'], excludedCategories: ['*'] } });
  await page.evaluate(() => { const f = window.__feel; f.t = []; f.last = 0; f.on = true; });
};
const out = {};
const stop = async (name) => {
  const t = await page.evaluate(() => { const f = window.__feel; f.on = false; return f.t; });
  out[name] = stats(t);
  if (trace) {
    const done = new Promise((r) => session.once('Tracing.tracingComplete', r));
    await session.send('Tracing.end');
    const { stream } = await done; let text = '';
    for (;;) { const c = await session.send('IO.read', { handle: stream }); text += c.data; if (c.eof) break; }
    await session.send('IO.close', { handle: stream });
    out[name].where = where(JSON.parse(text).traceEvents ?? JSON.parse(text));
  }
  console.log(name.padEnd(28), JSON.stringify(out[name]));
};
/** Busy time per thread, as a share of the measured span, and the heaviest event names. */
function where(events) {
  const threads = new Map();
  for (const e of events) if (e.ph === 'M' && e.name === 'thread_name') threads.set(`${e.pid}:${e.tid}`, e.args.name);
  const procs = new Map();
  for (const e of events) if (e.ph === 'M' && e.name === 'process_name') procs.set(e.pid, e.args.name);
  const xs = events.filter((e) => e.ph === 'X' && e.dur);
  if (!xs.length) return {};
  let t0 = Infinity; let t1 = 0; for (const e of xs) { t0 = Math.min(t0, e.ts); t1 = Math.max(t1, e.ts + e.dur); } const span = t1 - t0;
  const busy = new Map(); const names = new Map();
  const group = (n) => /FunctionCall|EvaluateScript|v8\.|V8\.|TimerFire|FireAnimationFrame|EventDispatch|RunMicrotasks|MinorGC|MajorGC/.test(n) ? 'script'
    : /UpdateLayoutTree|Layout|RecalculateStyles|HitTest|IntersectionObserver/.test(n) ? 'style+layout'
    : /Paint|Layerize|Commit|UpdateLayer|CompositeLayers|RasterTask|ImageDecode|Raster/.test(n) ? 'paint+raster' : null;
  for (const e of xs) {
    const key = `${procs.get(e.pid) ?? e.pid}/${threads.get(`${e.pid}:${e.tid}`) ?? e.tid}`;
    if (/RunTask|ThreadControllerImpl::RunTask|SimpleTaskExecutor|TaskGraphRunner::RunTask|ThreadPool_RunTask/.test(e.name)) busy.set(key, (busy.get(key) ?? 0) + e.dur);
    const g = /CrRendererMain/.test(key) ? group(e.name) : null;
    if (g) names.set(`${g}:${e.name}`, (names.get(`${g}:${e.name}`) ?? 0) + e.dur);
  }
  const pct = (v) => +(100 * v / span).toFixed(0);
  if (process.argv.includes('--long')) {
    // The heaviest single pieces of work, with when they began (ms into the measurement).
    const heavy = xs.filter((e) => e.dur > 12000 && !/RunTask|ThreadController|SimpleTaskExecutor|ProxyMain::BeginMainFrame|BeginMainThreadFrame|Scheduler::|DisplayScheduler|Graphics.Pipeline|PipelineReporter|EventLatency|LongTask|v8.callFunction|FireAnimationFrame|Receive mojo|MessagePipe|Closure|TaskQueue|BlinkScheduler|PageAnimator|Animate$|ProxyImpl|LayerTreeHost|WidgetBase|RenderFrameImpl|Document::|LocalFrameView/.test(e.name))
      .map((e) => `${Math.round((e.ts - t0) / 1000)}ms ${(threads.get(`${e.pid}:${e.tid}`) ?? '').replace('CrRendererMain', 'main').replace('CrGpuMain', 'GPU')} ${e.name}${e.args?.data?.functionName ? ':' + e.args.data.functionName : ''}${e.args?.data?.url ? ' ' + String(e.args.data.url).split('/').pop().slice(0, 30) : ''} ${Math.round(e.dur / 1000)}`);
    console.log('   ' + heavy.slice(0, 60).join('\n   '));
  }
  return {
    busy: Object.fromEntries([...busy].filter(([, v]) => pct(v) >= 3).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => [k, pct(v)])),
    main: Object.fromEntries([...names].filter(([, v]) => pct(v) >= 1).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v]) => [k, pct(v)])),
  };
}

await page.goto(`${server.url}/${query ? `?${query}` : ''}`);
if (css) await page.addStyleTag({ content: css });
await start();
await page.waitForFunction(() => document.documentElement.dataset.ink === 'done');
await stop('first visit: ink show');
await page.waitForFunction(() => document.querySelector('[data-hero]')?.hasAttribute('data-ready'));
await sleep(12000); // the world loads and warms up under the hero
const size = await page.evaluate(() => ({ w: innerWidth, h: innerHeight, dpr: devicePixelRatio, tier: document.querySelector('[data-hero]').dataset.tier, scale: document.querySelector('[data-hero]').dataset.renderScale ?? '1' }));
console.log(JSON.stringify(size));
await start(); await sleep(8000); await stop('opening at rest');
const go = async (id, ms) => { await start(); await page.locator(`[data-stop-bar] a[href="#${id}"]`).click(); await sleep(ms); await stop(`flight to ${id}`); };
await go('stealth', 4000);
await page.waitForFunction(() => document.querySelector('#stealth [data-book]')?.hasAttribute('data-open'));
await sleep(2500);
await start(); await sleep(6000); await stop('Stealth book at rest');
for (const n of [1, 2, 3]) { await sleep(1500); await start(); await page.locator('#stealth [data-book-next]').click(); await sleep(1100); await stop(`page turn ${n}`); }
await sleep(1500);
if (process.argv.includes('--short')) { await start(); await page.keyboard.press('Home'); await sleep(3000); await stop('back to the opening'); await browser.close(); await server.close(); process.exit(0); }
await go('aurora', 4000);
await sleep(2500);
await start(); await page.locator('[data-stop-bar] a[href="#java-marking-system"]').click(); await sleep(4000); await stop('flight to java');
await sleep(2000);
await start(); await page.keyboard.press('Home'); await sleep(3000); await stop('back to the opening');
out.size = { ...size, end: await page.evaluate(() => document.querySelector('[data-hero]').dataset.renderScale ?? '1') };
const gpu = await page.evaluate(() => { const c = document.createElement('canvas').getContext('webgl2'); const i = c.getExtension('WEBGL_debug_renderer_info'); return c.getParameter(i.UNMASKED_RENDERER_WEBGL); });
out.gpu = gpu; console.log(gpu, 'scale at end', out.size.end);
mkdirSync(join(RESULTS, 'feel'), { recursive: true });
writeFileSync(join(RESULTS, 'feel', `${label}.json`), JSON.stringify(out, null, 1));
await browser.close(); await server.close();
