// Measures whole visits to the built site (dist/) and writes one JSON file per run.
//
//   node scripts/perf/run.mjs --label baseline
//   node scripts/perf/run.mjs --label try --engines chromium --profiles desktop,cpu4 --scenarios visit --runs 1
//
// Scenarios:
//   visit   a first visit: the ink show, the 3D scene arriving, the world warming up, then
//           the whole path (the cut, every flight, every page of every book), then back home.
//   static  the plain scrolling page (?quality=static), scrolled top to bottom.
//   memory  the path walked round and round for --minutes (default 3), sampling the heap.
// Options: --gpu high (Chromium on the faster graphics card), --url (measure a running site),
// --dist <folder> (serve another build, say a copy of the old one), --resume (skip finished runs).
// Build first (npx astro build). Keep the windows visible and leave the machine alone.
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  BOOKS, PROFILES, RESULTS, STOPS, cls, firstMark, inp, launch, mark, openPage, round, serve, sleep, windowStats,
} from './lib.mjs';

const args = Object.fromEntries(process.argv.slice(2).join(' ').split('--').filter(Boolean).map((a) => {
  const [k, ...v] = a.trim().split(/\s+/);
  return [k, v.join(' ') || true];
}));
const list = (value, fallback) => (typeof value === 'string' ? value.split(',').map((s) => s.trim()) : fallback);
const label = args.label ?? 'run';
const engines = list(args.engines, ['chromium', 'firefox', 'webkit']);
const profiles = list(args.profiles, Object.keys(PROFILES));
const scenarios = list(args.scenarios, ['visit', 'static']);
const runs = Number(args.runs ?? 2);
const minutes = Number(args.minutes ?? 3);
const LONG = 120_000;

const state = (page) => page.evaluate(() => {
  const hero = document.querySelector('[data-hero]');
  const html = document.documentElement;
  return {
    tier: hero?.dataset.tier ?? null, ready: hero?.hasAttribute('data-ready') ?? false,
    stops: html.hasAttribute('data-stops'), stop: html.dataset.stop ?? null, ink: html.dataset.ink ?? null,
  };
});

/** Wait until the hero has settled on a tier and either shows 3D or the stills for good. */
async function heroUp(page) {
  await page.locator('[data-hero]:is([data-ready], [data-tier="fallback"])').waitFor({ state: 'attached', timeout: LONG });
}

async function renderer(page) {
  return page.evaluate(() => {
    try {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return 'no WebGL2';
      // (Firefox reports the card in RENDERER and warns about the debug extension.)
      const info = /firefox/i.test(navigator.userAgent) ? null : gl.getExtension('WEBGL_debug_renderer_info');
      return String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    } catch (e) { return `error: ${e}`; }
  });
}

async function arrive(page, id) {
  await page.waitForFunction((stop) => {
    const html = document.documentElement;
    if (stop === 'top') return html.dataset.stage === 'hero' && (html.dataset.stop ?? 'top') === 'top';
    return html.dataset.stop === stop && html.dataset.stage === 'world' && document.getElementById(stop)?.hasAttribute('data-shown');
  }, id, { timeout: LONG });
}

async function visit(page, base, windows) {
  await page.goto(`${base}/`, { waitUntil: 'commit', timeout: LONG });
  await heroUp(page);
  let s = await state(page);
  // The ink show (nothing to wait for with reduced motion, where it is a CSS fade).
  await page.waitForFunction(() => ['done', 'fade'].includes(document.documentElement.dataset.ink ?? 'done'), null, { timeout: LONG });
  if (s.tier === 'fallback') {
    await sleep(1500);
    return scrollPage(page, windows);
  }
  // The world is warmed once the first stop's book has been prepared, and ready 350 ms later.
  await page.waitForFunction(() => document.querySelector('[data-stop][data-ready]'), null, { timeout: LONG });
  await sleep(1500);
  windows.push(['rest at the hero', await mark(page, 'rest:start'), (await sleep(2000), await mark(page, 'rest:end'))]);

  for (const [index, id] of STOPS.entries()) {
    const from = await mark(page, `leg:${id}`);
    await page.keyboard.press('PageDown');
    await arrive(page, id);
    // The title gathers and the book opens (or the plaques and slips arrive).
    await sleep(2200);
    windows.push([`${index ? 'flight' : 'cut and flight'} to ${id}`, from, await mark(page, `leg:${id}:end`)]);
    if (!BOOKS.includes(id)) continue;
    const next = page.locator(`#${id} [data-book]`).getByRole('button', { name: 'Next page' });
    const turnsFrom = await mark(page, `book:${id}`);
    for (let turn = 0; turn < 12 && await next.isEnabled().catch(() => false); turn++) {
      await next.click();
      await sleep(1000);
    }
    await sleep(1500);
    windows.push([`${id} book: every page and the demo`, turnsFrom, await mark(page, `book:${id}:end`)]);
  }
  const home = await mark(page, 'leg:home');
  await page.keyboard.press('Home');
  await arrive(page, 'top');
  await sleep(2500);
  windows.push(['back to the hero', home, await mark(page, 'leg:home:end')]);
  s = await state(page);
  return s;
}

async function scrollPage(page, windows) {
  const from = await mark(page, 'scroll');
  const height = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  // (Scrolled from the page itself: a mouse wheel hangs in Firefox's touch contexts.)
  for (let y = 0; y < height; y += 300) {
    await page.evaluate(() => window.scrollBy({ top: 300, behavior: 'smooth' }));
    await sleep(160);
  }
  await sleep(800);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
  await sleep(800);
  windows.push(['scrolling the plain page', from, await mark(page, 'scroll:end')]);
  return state(page);
}

async function plain(page, base, windows) {
  await page.goto(`${base}/?quality=static`, { waitUntil: 'commit', timeout: LONG });
  await heroUp(page);
  await page.waitForFunction(() => ['done', 'fade'].includes(document.documentElement.dataset.ink ?? 'done'), null, { timeout: LONG });
  await sleep(1000);
  return scrollPage(page, windows);
}

async function memory(page, base, windows, cdp) {
  await page.goto(`${base}/`, { waitUntil: 'commit', timeout: LONG });
  await heroUp(page);
  const samples = [];
  const sample = async (lap) => {
    const nodes = await page.evaluate(() => document.getElementsByTagName('*').length);
    let heap = null;
    if (cdp) {
      await cdp.send('HeapProfiler.collectGarbage');
      const { metrics } = await cdp.send('Performance.getMetrics');
      heap = round((metrics.find((m) => m.name === 'JSHeapUsedSize')?.value ?? 0) / 1048576, 2);
    }
    samples.push({ lap, at: round((await mark(page, `lap:${lap}`)) / 1000), heapMB: heap, nodes });
  };
  if (cdp) await cdp.send('Performance.enable');
  if ((await state(page)).tier === 'fallback') return { ...(await state(page)), samples };
  await page.waitForFunction(() => document.querySelector('[data-stop][data-ready]'), null, { timeout: LONG });
  await sleep(2000);
  const end = Date.now() + minutes * 60_000;
  const from = await mark(page, 'laps');
  for (let lap = 0; Date.now() < end; lap++) {
    await sample(lap);
    for (const id of STOPS) {
      await page.keyboard.press('PageDown');
      await arrive(page, id);
      await sleep(1500);
      if (BOOKS.includes(id)) {
        await page.keyboard.press('ArrowRight');
        await sleep(900);
      }
    }
    await page.keyboard.press('Home');
    await arrive(page, 'top');
    await sleep(2000);
  }
  await sample('end');
  windows.push(['laps of the path', from, await mark(page, 'laps:end')]);
  return { ...(await state(page)), samples };
}

function summarise(perf, windows, scenario) {
  const result = { windows: {} };
  const end = perf.frames.at(-2) ?? 0;
  if (scenario === 'visit') {
    // The show itself: from the moment the name starts to the moment it has settled.
    const playing = firstMark(perf, 'html', 'data-ink', 'playing');
    const done = firstMark(perf, 'html', 'data-ink', 'done', playing ?? 0);
    const warm = perf.marks.find(([, w, n]) => w.startsWith('#') && n === 'data-ready')?.[0] ?? null;
    // The stage marks the hero ready at its first 3D frame. (The stop controller also sets
    // the attribute when it mounts, earlier: the last one before the world warms is the frame.)
    const ready = perf.marks.filter(([t, w, n]) => w === 'hero' && n === 'data-ready' && (warm == null || t < warm)).at(-1)?.[0] ?? null;
    const early = firstMark(perf, 'hero', 'data-ready');
    result.timeline = {
      firstPaint: round(perf.paints['first-contentful-paint'] ?? perf.paints['first-paint'] ?? null, 0),
      inkStarts: round(playing, 0), inkDone: round(done, 0), markedReady: round(early, 0), sceneArrives: round(ready, 0), worldWarm: round(warm, 0),
    };
    if (playing != null && done != null) result.windows['ink show'] = windowStats(perf, playing, done);
    // The 3D scene replaces the stills: the half second before its first frame and the second after.
    if (ready != null) result.windows['3D scene arrives'] = windowStats(perf, ready - 500, ready + 1000);
    if (ready != null && warm != null) result.windows['world loads and warms under the hero'] = windowStats(perf, ready + 1000, warm + 650);
  }
  for (const [name, from, to] of windows) result.windows[name] = windowStats(perf, from, to);
  result.whole = windowStats(perf, 0, end);
  result.lcp = perf.lcp ? { ...perf.lcp, time: round(perf.lcp.time, 0) } : null;
  result.cls = cls(perf);
  result.shifts = perf.shifts.slice(0, 12).map(([t, v, what]) => [round(t, 0), round(v, 4), what]);
  result.inp = inp(perf);
  result.slowEvents = [...perf.events].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([t, d, n, , delay]) => [round(t, 0), d, n, round(delay, 0)]);
  // The longest animation frames, with what ran in them (Chromium): the first place to look.
  result.loaf = [...perf.loaf].sort((a, b) => b.duration - a.duration).slice(0, 12)
    .map((f) => ({ ...f, start: round(f.start, 0), duration: round(f.duration, 0), blocking: round(f.blocking, 0), render: round(f.render, 0), style: round(f.style, 0) }));
  result.marks = perf.marks.map(([t, w, n, v]) => [round(t, 0), w, n, v]);
  result.hidden = perf.hidden;
  return result;
}

await mkdir(join(RESULTS, label), { recursive: true });
const server = args.url ? null : await serve(0, typeof args.dist === 'string' ? args.dist : undefined);
const base = typeof args.url === 'string' ? args.url.replace(/\/$/, '') : server.url;
let failures = 0;

for (const engine of engines) {
  const browser = await launch(engine, { gpu: args.gpu });
  for (const profile of profiles) {
    if (PROFILES[profile].chromiumOnly && engine !== 'chromium') continue;
    for (const scenario of scenarios) {
      if (scenario === 'memory' && profile !== 'desktop') continue;
      for (let run = 1; run <= (scenario === 'memory' ? 1 : runs); run++) {
        const name = `${engine}-${profile}-${scenario}-${run}`;
        // --resume: keep the runs already written under this label.
        if (args.resume && existsSync(join(RESULTS, label, `${name}.json`))) continue;
        const started = Date.now();
        const { context, page, cdp, log } = await openPage(browser, engine, profile);
        const windows = [];
        let outcome = null;
        let error = null;
        try {
          await page.bringToFront();
          outcome = scenario === 'visit' ? await visit(page, base, windows)
            : scenario === 'static' ? await plain(page, base, windows)
            : await memory(page, base, windows, cdp);
        } catch (e) {
          error = String(e?.message ?? e).split('\n')[0];
          failures++;
        }
        let record = { name, engine, profile, scenario, run, error, log };
        try {
          const perf = await page.evaluate(() => window.__perf);
          record = {
            ...record, outcome, renderer: await renderer(page), userAgent: await page.evaluate(() => navigator.userAgent),
            throttled: PROFILES[profile].cpu && engine === 'chromium' ? PROFILES[profile].cpu : 1,
            ...summarise(perf, windows, scenario),
          };
        } catch (e) { record.error ??= String(e?.message ?? e).split('\n')[0]; }
        await writeFile(join(RESULTS, label, `${name}.json`), JSON.stringify(record, null, 1));
        await context.close();
        const w = record.whole;
        console.log(`${name}: ${error ? `FAILED ${error}` : 'ok'} in ${Math.round((Date.now() - started) / 1000)} s`
          + (w ? ` · tier ${record.outcome?.tier} · worst frame ${w.max} ms · over 50 ms: ${w.over50}` : '')
          + ` · console ${log.console.length} · errors ${log.errors.length}`);
      }
    }
  }
  await browser.close();
}
await server?.close();
process.exitCode = failures ? 1 : 0;
