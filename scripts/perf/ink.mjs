// node scripts/perf/ink.mjs all --label check
// Build first and keep the headed window visible throughout the run.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import {
  PROFILES, RESULTS, firstMark, launch, mark, openPage, round, serve, sleep, windowStats,
} from './lib.mjs';

const command = process.argv[2];
const args = Object.fromEntries(process.argv.slice(3).join(' ').split('--').filter(Boolean).map((a) => {
  const [key, ...value] = a.trim().split(/\s+/);
  return [key, value.join(' ')];
}));
const { label, engine = 'chromium', mode = 'both', profile = 'desktop' } = args;
const commands = { film, edgestep, func, cut, bar };
if (!(command === 'all' || Object.hasOwn(commands, command)) ||
    !label || !/^[\w-][\w.-]*$/.test(label) ||
    !['chromium', 'firefox', 'webkit'].includes(engine) ||
    !['day', 'night', 'both'].includes(mode) ||
    !['desktop', 'mobile', 'cpu4', 'cpu6'].includes(profile) ||
    (PROFILES[profile].chromiumOnly && engine !== 'chromium')) {
  console.error('Use film|edgestep|func|cut|bar|all --label name [--engine chromium|firefox|webkit] [--mode day|night|both] [--profile desktop|mobile|cpu4|cpu6]. CPU profiles require Chromium.');
  process.exit(1);
}

const LONG = 120_000;
const out = join(RESULTS, label, 'ink');
const json = (file, data) => writeFile(join(out, file), JSON.stringify(data, null, 2) + '\n');
const ink = (perf, value, after) => firstMark(perf, 'html', 'data-ink', value, after);
const done = (page) => page.locator('html[data-ink="done"]').waitFor({ state: 'attached' });
const clock = (page) => page.evaluate(() => performance.now());
const at = (page, time) => page.waitForFunction((t) => performance.now() >= t, time);

class Failure extends Error {}
function check(ok, reason) {
  if (!ok) throw new Failure(reason);
}

async function playing(page) {
  await page.waitForFunction(() => ['playing', 'done'].includes(document.documentElement.dataset.ink));
  const start = ink(await page.evaluate(() => ({ marks: window.__perf.marks })), 'playing');
  check(start != null, 'No playing mark');
  return start;
}

async function visit(theme, run, options = {}) {
  const session = await openPage(browser, engine, options.profile ?? profile, options.extra);
  const { page, context } = session;
  try {
    page.setDefaultTimeout(LONG);
    await context.addInitScript(({ theme, seen }) => {
      localStorage.setItem('aj-portfolio-mode', theme);
      if (seen) localStorage.setItem('aj-ink-seen', '1');
    }, { theme, seen: options.seen });
    if (options.init) await context.addInitScript(options.init);
    await options.before?.(session);
    await page.goto(server.url, { waitUntil: 'domcontentloaded' });
    return await run(session);
  } finally {
    await context.close();
  }
}

function nameClip(page) {
  return page.evaluate(() => {
    const boxes = ['[data-hero-name]', '[data-kana]', '[data-hero-seal]'].map((s) =>
      document.querySelector('[data-hero] ' + s).getBoundingClientRect());
    const x = Math.max(0, Math.floor(Math.min(...boxes.map(b => b.left))) - 40);
    const y = Math.max(0, Math.floor(Math.min(...boxes.map(b => b.top))) - 40);
    return {
      x, y,
      width: Math.min(innerWidth, Math.ceil(Math.max(...boxes.map(b => b.right))) + 40) - x,
      height: Math.min(innerHeight, Math.ceil(Math.max(...boxes.map(b => b.bottom))) + 40) - y,
    };
  });
}

async function film(theme) {
  const frames = [];
  const folder = join(out, theme);
  await mkdir(folder, { recursive: true });
  const before = async ({ cdp }) => {
    if (!cdp) return;
    cdp.on('Page.screencastFrame', ({ sessionId, metadata, data }) => {
      void cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
      frames.push({ epoch: metadata.timestamp * 1000, data: Buffer.from(data, 'base64') });
    });
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 90, everyNthFrame: 1 });
  };
  return visit(theme, async ({ page, cdp }) => {
    const start = await playing(page);
    const origin = await page.evaluate(() => performance.timeOrigin);
    const clip = await nameClip(page);
    const stills = {};
    const targets = [['writing', 1700], ['drying', 3000], ['shine', 3700]];
    // Interleave stills with the fallback loop so screenshots never queue behind one another.
    while (targets.length || !cdp) {
      const now = await clock(page);
      check(now - start < LONG, 'Film timed out');
      if (targets.length && now >= start + targets[0][1]) {
        const [name] = targets.shift();
        stills[name] = round(now - start);
        await page.screenshot({ clip, path: join(folder, name + '.png') });
      } else if (cdp) {
        await at(page, start + targets[0][1]);
      } else {
        const data = await page.screenshot({ type: 'jpeg', quality: 90 });
        const end = await clock(page);
        frames.push({ epoch: origin + (now + end) / 2, data });
        if (await page.evaluate(() => document.documentElement.dataset.ink === 'done')) break;
      }
    }
    await done(page);
    if (cdp) await cdp.send('Page.stopScreencast');
    const perf = await page.evaluate(() => window.__perf);
    const end = ink(perf, 'done', start);
    check(end > start && !targets.length, 'Incomplete show');
    const index = [];
    let longest = 0, from = 0;
    const names = new Set();
    for (const { epoch, data } of frames.sort((a, b) => a.epoch - b.epoch)) {
      const ms = round(epoch - origin - start, 3);
      if (!(ms >= 0 && ms <= end - start)) continue;
      const base = String(Math.round(ms)).padStart(6, '0');
      const file = base + (names.has(base) ? '-' + index.length : '') + '.jpg';
      names.add(base);
      const previous = index.at(-1)?.ms;
      if (ms - previous > longest) {
        longest = ms - previous;
        from = previous;
      }
      index.push({ file, ms });
      await writeFile(join(folder, file), data);
    }
    await json(join(theme, 'index.json'), index);
    check(index.length >= 2, 'Too few film frames');
    const raf = windowStats(perf, start, end);
    const gapMs = round(longest);
    const durationMs = round(end - start);
    return {
      pass: true, frames: index.length, gapMs, gapFromMs: from, startMs: start, durationMs, raf, stills,
      reason: `${index.length} frames, longest gap ${gapMs} ms at ${from} ms, start ${round(start)} ms, duration ${durationMs} ms, rAF ${raf.fps} fps (p95 ${raf.p95} ms, max ${raf.max} ms)`,
    };
  }, { before });
}

const pixels = (png) => sharp(png).removeAlpha().greyscale().raw().toBuffer();

// Compare paired background pixels on the same row. The finished name against
// the bare scene masks the serif and glow. Also reject new bright or dark
// strokes that only exist in the moving brush layer.
function brightnessStep(frame, reference, bare, width, x) {
  let sum = 0, pairs = 0;
  for (let row = 0; row < frame.length; row += width) {
    for (let d = 2; d <= 10; d++) {
      const left = row + x - d;
      const right = row + x + d;
      if ([left, right].some(i => Math.abs(reference[i] - bare[i]) > 4 ||
          Math.abs(frame[i] - bare[i]) > 24)) continue;
      sum += frame[right] - frame[left];
      pairs++;
    }
  }
  check(pairs >= 50, 'Too little background at wipe');
  return { pairs, step: Math.abs(sum / pairs) };
}

async function edgestep({ page }) {
  await playing(page);
  const clip = await nameClip(page);
  const capture = (style) => page.screenshot({ clip, scale: 'css', style });
  const shots = [];
  // The worker can start late. Follow the actual animation and briefly hold
  // both polygons together while the browser takes each screenshot.
  for (const fraction of [0.15, 0.32, 0.5, 0.68, 0.85]) {
    await page.waitForFunction(f => {
      const canvas = document.querySelector('[data-hero] [data-ink-canvas="name"]');
      const animation = canvas.getAnimations()[0];
      if (document.documentElement.dataset.ink === 'done') return true;
      if (!animation) return false;
      const { delay, duration } = animation.effect.getTiming();
      return animation.currentTime >= delay + duration * f;
    }, fraction);
    const line = await page.evaluate(() => {
      const canvas = document.querySelector('[data-hero] [data-ink-canvas="name"]');
      const set = document.querySelector('[data-hero] [data-ink-set]');
      const wipe = canvas.getAnimations()[0];
      if (!wipe || wipe.playState === 'finished') return null;
      const time = wipe.currentTime;
      window.__wipes = [wipe, ...set.getAnimations()].map(a => [a, a.startTime]);
      for (const [a] of window.__wipes) {
        a.pause();
        a.currentTime = time;
      }
      const polygon = getComputedStyle(canvas).clipPath;
      return canvas.getBoundingClientRect().left + parseFloat(polygon.split('(')[1]);
    });
    if (line == null) break;
    const png = await capture();
    const active = await page.evaluate(() => {
      // Restore the original timeline so capture latency doesn't add up.
      for (const [a, start] of window.__wipes) {
        if (a.playState === 'idle') continue;
        if (start == null) a.play();
        else a.startTime = start;
      }
      delete window.__wipes;
      return document.documentElement.dataset.ink === 'playing';
    });
    const x = Math.round(line - clip.x);
    if (active && x >= 10 && x < clip.width - 10) shots.push({ x, png });
  }
  await done(page);
  await sleep(500);
  const reference = await pixels(await capture());
  // Playwright removes this screenshot-only style immediately afterwards.
  const bare = await pixels(await capture('[data-hero] [data-hero-name] { visibility: hidden !important; }'));
  const samples = [];
  for (const { x, png } of shots) {
    const frame = await pixels(png);
    samples.push({ x: x + clip.x, ...brightnessStep(frame, reference, bare, clip.width, x) });
  }
  check(new Set(samples.map(s => s.x)).size >= 3, 'Fewer than three distinct wipe positions');
  const maxStep = Math.max(...samples.map(s => s.step));
  return { pass: maxStep <= 2, maxStep, samples, reason: `largest step ${round(maxStep, 3)}/255 (limit 2)` };
}

// Check ancestors too, since the wipe clips the set, not the h1.
function visibleName(all) {
  const selectors = ['h1[data-ink-name]'];
  if (all) selectors.push('[data-kana]', '[data-hero-seal]', '.hero__intro');
  return selectors.every(selector => {
    let el = document.querySelector('[data-hero] ' + selector);
    if (!el?.getBoundingClientRect().width) return false;
    while (el) {
      const css = getComputedStyle(el);
      if (css.opacity !== '1' || css.visibility !== 'visible' || css.clipPath !== 'none') return false;
      el = el.parentElement;
    }
    return true;
  });
}

async function skip({ page }) {
  await at(page, await playing(page) + 1500);
  await page.evaluate(() => window.addEventListener('keydown', () => {
    window.__keyTime = performance.now();
  }, { capture: true, once: true }));
  await page.keyboard.press('Escape');
  await done(page);
  const visible = await page.evaluate(visibleName, true);
  const elapsed = await page.evaluate(() => performance.now() - window.__keyTime);
  check(visible && elapsed <= 150, `After ${round(elapsed)} ms, all parts visible = ${visible}`);
  return `All parts visible in ${round(elapsed)} ms`;
}

function trackReduced() {
  window.__resized = false;
  new MutationObserver(records => {
    if (records.some(r => r.target.matches('[data-ink-canvas]'))) window.__resized = true;
  }).observe(document, { subtree: true, attributes: true, attributeFilter: ['width', 'height'] });
}

async function reduced({ page }) {
  await page.waitForFunction(visibleName, false, { timeout: 1500 });
  const time = await clock(page);
  await at(page, 1500);
  const calm = await page.evaluate(() => {
    const states = window.__perf.marks.filter(([, who, key]) => who === 'html' && key === 'data-ink');
    return states.length && states.every(([, , , state]) => ['fade', 'done'].includes(state)) &&
      document.querySelectorAll('[data-hero] [data-ink-canvas]').length === 2 && !window.__resized;
  });
  check(calm, 'Unexpected ink state or canvas sizing under reduced motion');
  check(time <= 1500, `Name visible late at ${round(time)} ms`);
  return `Name visible at ${round(time)} ms, canvases untouched`;
}

async function kana({ page }, touch) {
  await done(page);
  const sound = page.locator('[data-hero] [data-kana] .hero__kana-sound:not(.is-dot)').first();
  const id = await sound.getAttribute('data-sound');
  const lit = () => page.locator('[data-hero] h1 [data-sound].is-lit').evaluateAll(els => els.map(e => e.dataset.sound));
  check(!(await lit()).length, 'Letters already lit');
  if (touch) await sound.tap();
  else await sound.hover();
  const ids = await lit();
  check(ids.length && ids.every(value => value === id), 'Matching letters did not light exclusively');
  if (touch) await sound.tap();
  else await page.mouse.move(0, 0);
  check(!(await lit()).length, 'Letters stayed lit');
  return 'Matching letters lit and cleared';
}

async function returning({ page }) {
  const start = await playing(page);
  await done(page);
  const perf = await page.evaluate(() => ({ marks: window.__perf.marks }));
  const initial = perf.marks.find(([, who, key]) => who === 'html' && key === 'data-ink');
  check(initial?.[3] === 'quick', 'Visit did not start quick');
  const duration = ink(perf, 'done', start) - start;
  check(duration > 0 && duration <= 2500, 'Quick show outside 2500 ms window');
  return `Quick show took ${round(duration)} ms`;
}

async function func(theme) {
  const results = {};
  const cases = [
    ['skip', skip],
    ['reduced', reduced, { init: trackReduced, extra: { reducedMotion: 'reduce' } }],
    ['hover', session => kana(session, false), { profile: profile === 'mobile' ? 'desktop' : profile }],
    ['tap', session => kana(session, true), { profile: 'mobile' }],
    ['return', returning, { seen: true }],
  ];
  for (const [name, run, options] of cases) {
    results[name] = await measure(async () => ({ pass: true, reason: await visit(theme, run, options) }));
  }
  return {
    pass: Object.values(results).every(r => r.pass), results,
    reason: Object.entries(results).map(([name, r]) => `\n  ${name} ${status(r)} ${r.reason}`).join(''),
  };
}

async function cut({ page, log }, theme) {
  await playing(page);
  await done(page);
  await page.locator('[data-stop][data-ready]:not([data-hero]):not(html)').first().waitFor({ state: 'attached' });
  await sleep(1000);
  await page.keyboard.press('PageDown');
  await page.waitForFunction(() => document.documentElement.dataset.stage === 'opening');
  await sleep(550);
  const halves = await page.evaluate(() => {
    const original = document.querySelector('[data-hero] h1[data-ink-name]');
    if (document.documentElement.dataset.stage !== 'opening' || document.documentElement.dataset.ink !== 'done') return [];
    return Array.from(document.querySelectorAll('.cut__stage .cut__half'), half => {
      const shot = half.querySelector('canvas.cut__shot');
      const title = half.querySelector('.hero__copy h1[data-ink-name]');
      const set = title?.closest('[data-ink-set]');
      const snapshot = !!shot?.width && !!shot.height && shot.checkVisibility({ checkOpacity: true }) &&
        shot.getContext('2d').getImageData(shot.width / 2, shot.height / 2, 1, 1).data[3] > 0;
      const finished = !!set && title.textContent === original.textContent &&
        title.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) &&
        getComputedStyle(set).opacity === '1' && getComputedStyle(set).clipPath === 'none';
      return { snapshot, finished, polygon: getComputedStyle(half).clipPath.startsWith('polygon(') };
    });
  });
  await page.screenshot({ path: join(out, 'cut-' + theme + '.png') });
  await page.waitForFunction(() => document.documentElement.dataset.stage === 'world' &&
    document.querySelector('[data-stop][data-shown]'));
  const home = await mark(page, 'home');
  await page.keyboard.press('Home');
  await page.waitForFunction(() => document.documentElement.dataset.stage === 'hero');
  await done(page);
  const perf = await page.evaluate(() => ({ marks: window.__perf.marks }));
  const start = ink(perf, 'playing', home);
  const end = ink(perf, 'done', start);
  const quick = ink(perf, 'quick', home);
  const replayMs = start == null || end == null ? null : round(end - start);
  const errors = log.errors.length;
  const valid = halves.length === 2 && halves.every(h => h.snapshot && h.finished && h.polygon);
  return {
    pass: valid && quick != null && quick <= start && replayMs > 0 && !errors, halves, quick, replayMs, errors,
    reason: `both snapshots and names visible = ${valid}, replay ${replayMs ?? 'missing'} ms, ${errors} page errors`,
  };
}

function sampleBar() {
  const samples = window.__barSamples = [];
  let shown;
  function tick() {
    const now = performance.now();
    if (document.documentElement?.hasAttribute('data-ink-shown')) shown ??= now;
    const bar = document.querySelector('[data-stop-bar]');
    if (bar) samples.push([now, Number(getComputedStyle(bar).opacity), shown != null]);
    if (shown != null && now >= shown + 2000) window.__barDone = true;
    else requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

async function bar({ page }) {
  await page.waitForFunction(() => window.__barDone);
  const { samples, marks } = await page.evaluate(() => ({
    samples: window.__barSamples, marks: window.__perf.marks,
  }));
  const shownMs = firstMark({ marks }, 'html', 'data-ink-shown');
  const before = samples.filter(([, , shown]) => !shown);
  check(before.length && shownMs != null, 'Missing stop bar samples or shown mark');
  const maxBefore = Math.max(...before.map(([, opacity]) => opacity));
  const first = samples.find(([, opacity, shown]) => shown && opacity > 0);
  const full = samples.find(([, opacity, shown]) => shown && opacity === 1);
  const fadeMs = full ? round(full[0] - first[0]) : null;
  const toFullMs = full ? round(full[0] - shownMs) : null;
  return {
    pass: maxBefore === 0 && !!full, maxBefore, shownMs, fadeMs, toFullMs, samples,
    reason: `peak before shown ${maxBefore}, shown at ${round(shownMs)} ms, ` +
      (full ? `fade ${fadeMs} ms (${toFullMs} ms including delay)` : 'never fully visible'),
  };
}

const status = result => result.pass ? 'PASS' : 'FAIL';
async function measure(run) {
  try {
    return await run();
  } catch (error) {
    // Browser errors can include local paths and page contents.
    const reason = error instanceof Failure ? error.message :
      error.name === 'TimeoutError' ? 'Timed out waiting for the expected page state' : 'Measurement error';
    return { pass: false, reason };
  }
}

await mkdir(out, { recursive: true });
const server = await serve();
let browser;
const summary = [];
try {
  browser = await launch(engine);
  for (const name of command === 'all' ? Object.keys(commands) : [command]) {
    const report = { engine, profile };
    for (const theme of mode === 'both' ? ['day', 'night'] : [mode]) {
      const result = await measure(() => {
        if (name === 'film' || name === 'func') return commands[name](theme);
        return visit(theme, session => commands[name](session, theme), name === 'bar' ? { init: sampleBar } : {});
      });
      report[theme] = result;
      summary.push(`${name} ${theme} ${status(result)} ${result.reason}`);
      if (!result.pass) process.exitCode = 1;
    }
    await json(name + '.json', report);
  }
  console.log(summary.join('\n'));
} finally {
  await browser?.close();
  await server.close();
}
