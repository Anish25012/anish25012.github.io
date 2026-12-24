// Shared pieces of the performance scripts: a static server for dist/ (gzip, like GitHub
// Pages), browser launch, the in-page probe, the test profiles and the statistics.
//
// Everything is measured in visible (headed) windows: a hidden or covered window gets its
// requestAnimationFrame throttled, which looks like 1 s freezes that are not the site's.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, firefox, webkit } from '@playwright/test';

export const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));
export const DIST = join(ROOT, 'dist');
export const RESULTS = join(ROOT, 'perf-results');
export const STOPS = ['stealth', 'aurora', 'java-marking-system', 'skills', 'contact'];
export const BOOKS = ['stealth', 'aurora', 'java-marking-system'];

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg',
  '.png': 'image/png', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary', '.hdr': 'application/octet-stream',
  '.pdf': 'application/pdf', '.ico': 'image/x-icon', '.txt': 'text/plain', '.xml': 'application/xml',
  '.ktx2': 'image/ktx2', '.wasm': 'application/wasm', '.bin': 'application/octet-stream',
};
const TEXT = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg', '.txt', '.xml']);

/** Serves dist/ the way GitHub Pages does: gzip for text, a ten-minute cache. */
export async function serve(port = 0, folder = DIST) {
  const root = resolve(ROOT, folder);
  const cache = new Map();
  const server = createServer(async (req, res) => {
    try {
      let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (path.endsWith('/')) path += 'index.html';
      const file = normalize(join(root, path));
      if (!file.startsWith(root)) throw new Error('outside');
      let entry = cache.get(file);
      if (!entry) {
        if (!(await stat(file)).isFile()) throw new Error('not a file');
        const raw = await readFile(file);
        const ext = extname(file).toLowerCase();
        entry = { raw, gz: TEXT.has(ext) ? gzipSync(raw) : null, type: TYPES[ext] ?? 'application/octet-stream' };
        cache.set(file, entry);
      }
      const gz = entry.gz && /\bgzip\b/.test(req.headers['accept-encoding'] ?? '');
      const body = gz ? entry.gz : entry.raw;
      res.writeHead(200, {
        'content-type': entry.type, 'content-length': body.length, 'cache-control': 'max-age=600',
        ...(gz ? { 'content-encoding': 'gzip' } : {}),
      });
      res.end(body);
    } catch {
      res.writeHead(404, { 'content-type': 'text/plain' });
      res.end('Not found');
    }
  });
  await new Promise((done) => server.listen(port, '127.0.0.1', done));
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((done) => server.close(done)) };
}

/** Slow 4G as Lighthouse and Chrome DevTools define it. */
export const SLOW_4G = { down: 1.6e6 / 8, up: 750e3 / 8, rtt: 150 };

/**
 * The settings a visit is measured under. `cpu` and exact network shaping exist only in
 * Chromium (DevTools protocol); in Firefox and WebKit the network is approximated by
 * delaying each response, and the cpu profiles are skipped.
 */
export const PROFILES = {
  desktop: { viewport: { width: 1440, height: 900 } },
  cpu4: { viewport: { width: 1440, height: 900 }, cpu: 4, chromiumOnly: true },
  cpu6: { viewport: { width: 1440, height: 900 }, cpu: 6, chromiumOnly: true },
  // A mid-tier phone: Lighthouse's Moto G Power screen, and a 4x slower processor in Chromium.
  mobile: { viewport: { width: 412, height: 823 }, dpr: 1.75, mobile: true, cpu: 4 },
  slow: { viewport: { width: 1440, height: 900 }, net: SLOW_4G },
  reduced: { viewport: { width: 1440, height: 900 }, reducedMotion: true },
};

const ENGINES = { chromium, firefox, webkit };

export async function launch(engine, { gpu } = {}) {
  const args = engine === 'chromium' ? [
    '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    '--disable-background-timer-throttling', '--window-position=0,0',
    ...(gpu === 'high' ? ['--force_high_performance_gpu'] : []),
  ] : [];
  return ENGINES[engine].launch({ headless: false, args });
}

/** A fresh visitor: empty storage and cache, with the probe installed and the profile applied. */
export async function openPage(browser, engine, profile, extra = {}) {
  const p = PROFILES[profile];
  const context = await browser.newContext({
    viewport: p.viewport,
    deviceScaleFactor: p.dpr ?? 1,
    hasTouch: !!p.mobile,
    ...(p.mobile && engine !== 'firefox' ? { isMobile: true } : {}),
    reducedMotion: p.reducedMotion ? 'reduce' : 'no-preference',
    ...extra,
  });
  await context.addInitScript(probe);
  const page = await context.newPage();
  const log = { console: [], errors: [], failed: [] };
  page.on('console', (m) => {
    if (m.type() !== 'error' && m.type() !== 'warning') return;
    log.console.push({ type: m.type(), text: m.text().slice(0, 400), url: m.location().url });
  });
  page.on('pageerror', (e) => log.errors.push(String(e.message).slice(0, 400)));
  page.on('requestfailed', (r) => log.failed.push(`${r.url()} ${r.failure()?.errorText ?? ''}`));
  page.on('response', (r) => { if (r.status() >= 400) log.failed.push(`${r.url()} ${r.status()}`); });

  let cdp = null;
  if (engine === 'chromium') {
    cdp = await context.newCDPSession(page);
    if (p.cpu) await cdp.send('Emulation.setCPUThrottlingRate', { rate: p.cpu });
    if (p.net) {
      await cdp.send('Network.enable');
      await cdp.send('Network.emulateNetworkConditions', {
        offline: false, latency: p.net.rtt, downloadThroughput: p.net.down, uploadThroughput: p.net.up,
      });
    }
  } else if (p.net) {
    // An approximation: each response waits a round trip plus its size at the link's speed.
    // (Only real requests: intercepting blob: URLs breaks the models' textures in WebKit.)
    await context.route(/^https?:\/\//, async (route) => {
      try {
        const response = await route.fetch();
        const size = Number(response.headers()['content-length'] ?? (await response.body()).length);
        await new Promise((done) => setTimeout(done, p.net.rtt + (size / p.net.down) * 1000));
        await route.fulfill({ response });
      } catch { await route.abort().catch(() => {}); }
    });
  }
  return { context, page, cdp, log, profile: p };
}

/**
 * Runs in the page before anything else. Records every frame, long tasks, layout shifts,
 * the largest paint, input delays, and when the site's own state attributes change
 * (data-ink, data-stage, data-stop, data-ready...), all on the page's clock.
 */
export function probe() {
  if (window.__perf || window.top !== window) return;
  const P = window.__perf = {
    frames: [], long: [], loaf: [], shifts: [], lcp: null, paints: {}, events: [], marks: [], hidden: document.hidden,
  };
  let last = 0;
  const tick = (t) => {
    if (last) P.frames.push(t, t - last);
    last = t;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  document.addEventListener('visibilitychange', () => { if (document.hidden) P.hidden = true; });
  const observe = (type, fn, options = {}) => {
    // (Asking for a type the browser lacks logs a warning in Firefox: check first.)
    if (!(PerformanceObserver.supportedEntryTypes ?? []).includes(type)) return;
    try { new PerformanceObserver((list) => list.getEntries().forEach(fn)).observe({ type, buffered: true, ...options }); } catch { /* not in this browser */ }
  };
  observe('longtask', (e) => P.long.push([e.startTime, e.duration]));
  observe('long-animation-frame', (e) => P.loaf.push({
    start: e.startTime, duration: e.duration, blocking: e.blockingDuration, render: e.renderStart, style: e.styleAndLayoutStart,
    scripts: (e.scripts ?? []).map((s) => ({
      ms: Math.round(s.duration), invoker: s.invoker, fn: s.sourceFunctionName,
      url: String(s.sourceURL ?? '').split('/').pop(), layout: Math.round(s.forcedStyleAndLayoutDuration ?? 0),
    })).filter((s) => s.ms >= 5),
  }));
  observe('layout-shift', (e) => {
    if (e.hadRecentInput) return;
    P.shifts.push([e.startTime, e.value, (e.sources ?? []).map((s) => {
      const n = s.node;
      return n && n.nodeType === 1 ? `${n.tagName.toLowerCase()}${n.id ? '#' + n.id : ''}.${String(n.className?.baseVal ?? n.className ?? '').split(' ')[0]}` : '?';
    }).join(',')]);
  });
  observe('largest-contentful-paint', (e) => {
    const el = e.element;
    P.lcp = { time: e.startTime, size: e.size, what: el ? `${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}` : (e.url ?? '').split('/').pop() };
  });
  observe('paint', (e) => { P.paints[e.name] = e.startTime; });
  observe('event', (e) => {
    if (e.interactionId || /^(key|pointer|click|mouse(down|up)|touch)/.test(e.name)) {
      P.events.push([e.startTime, e.duration, e.name, e.interactionId ?? 0, e.processingStart - e.startTime]);
    }
  }, { durationThreshold: 16 });
  const NAMES = ['data-ink', 'data-ink-shown', 'data-stage', 'data-stop', 'data-at', 'data-stops', 'data-fading', 'data-ready', 'data-tier', 'data-shown', 'data-open', 'data-here', 'data-render-scale'];
  const watch = () => new MutationObserver((records) => {
    const now = performance.now();
    for (const r of records) {
      const el = r.target;
      if (el.nodeType !== 1) continue;
      const who = el === document.documentElement ? 'html' : el.id ? `#${el.id}` : el.hasAttribute('data-hero') ? 'hero' : el.hasAttribute('data-book') ? `book:${el.closest('[id]')?.id}` : null;
      if (who) P.marks.push([now, who, r.attributeName, el.getAttribute(r.attributeName)]);
    }
  }).observe(document, { attributes: true, subtree: true, attributeFilter: NAMES });
  watch();
}

/** A named moment, on the page's clock. */
export const mark = (page, name) => page.evaluate((n) => {
  const t = performance.now();
  window.__perf.marks.push([t, 'step', n, '']);
  return t;
}, name);

export const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

const quantile = (sorted, q) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] : 0);
const round = (n, d = 1) => (n == null ? null : Math.round(n * 10 ** d) / 10 ** d);

/** Frame statistics for the part of the visit between two times (ms on the page's clock). */
export function windowStats(perf, from, to) {
  const gaps = [];
  const worst = [];
  for (let i = 0; i < perf.frames.length; i += 2) {
    const t = perf.frames[i];
    const gap = perf.frames[i + 1];
    // A frame belongs to the window if the gap before it overlaps the window.
    if (t <= from || t - gap >= to) continue;
    gaps.push(gap);
    worst.push([round(t), round(gap)]);
  }
  worst.sort((a, b) => b[1] - a[1]);
  const sorted = [...gaps].sort((a, b) => a - b);
  const long = perf.long.filter(([s, d]) => s + d > from && s < to);
  const span = Math.max(1, to - from);
  return {
    ms: round(span, 0),
    frames: gaps.length,
    fps: round((gaps.length / span) * 1000),
    p50: round(quantile(sorted, 0.5)),
    p95: round(quantile(sorted, 0.95)),
    p99: round(quantile(sorted, 0.99)),
    max: round(sorted.at(-1) ?? 0),
    over50: gaps.filter((g) => g > 50).length,
    over33: gaps.filter((g) => g > 33.4).length,
    worst: worst.slice(0, 5),
    longTasks: long.length,
    longestTask: round(Math.max(0, ...long.map(([, d]) => d)), 0),
    blocking: round(long.reduce((sum, [, d]) => sum + Math.max(0, d - 50), 0), 0),
  };
}

export const firstMark = (perf, who, name, value, after = 0) =>
  perf.marks.find(([t, w, n, v]) => t >= after && w === who && n === name && (value === undefined || v === value))?.[0] ?? null;

/** Interaction to next paint: the slowest interaction (there are too few for a percentile). */
export function inp(perf) {
  const byId = new Map();
  for (const [, duration, name, id] of perf.events) {
    const key = id || `${name}`;
    if (!id) continue;
    byId.set(key, Math.max(byId.get(key) ?? 0, duration));
  }
  const all = [...byId.values()].sort((a, b) => b - a);
  return { count: all.length, worst: all[0] ?? null, second: all[1] ?? null };
}

export function cls(perf) {
  // Session windows, as the metric defines them: gaps under 1 s, at most 5 s long.
  let best = 0, current = 0, start = 0, prev = -1e9;
  for (const [t, v] of perf.shifts) {
    if (t - prev > 1000 || t - start > 5000) { current = 0; start = t; }
    current += v;
    prev = t;
    best = Math.max(best, current);
  }
  return round(best, 4);
}

export { round };
