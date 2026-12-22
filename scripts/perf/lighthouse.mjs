// Lighthouse on the built site: the mobile preset (a mid-tier phone: 4x slower processor,
// slow 4G) and the desktop preset, for the site and for its plain page.
//
//   node scripts/perf/lighthouse.mjs --label baseline [--runs 3] [--url http://...]
//
// Chrome runs in a visible window so the real graphics card is used and the site picks
// the tier a visitor would get (headless Chrome has no GPU and would show the stills).
// Writes perf-results/<label>/lighthouse.json and scripts/perf/reports/<label>-lighthouse.md.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import lighthouse, { desktopConfig } from 'lighthouse';
import { launch } from 'chrome-launcher';
import { chromium } from '@playwright/test';
import { RESULTS, ROOT, serve } from './lib.mjs';

const args = Object.fromEntries(process.argv.slice(2).join(' ').split('--').filter(Boolean).map((a) => {
  const [k, ...v] = a.trim().split(/\s+/);
  return [k, v.join(' ') || true];
}));
const label = args.label ?? 'run';
const runs = Number(args.runs ?? 3);
const server = args.url ? null : await serve(0, typeof args.dist === 'string' ? args.dist : undefined);
const base = typeof args.url === 'string' ? args.url.replace(/\/$/, '') : server.url;

const PAGES = { site: '/', 'plain page': '/?quality=static' };
const PRESETS = { mobile: undefined, desktop: desktopConfig };
const median = (v) => [...v].sort((a, b) => a - b)[Math.floor((v.length - 1) / 2)];
const results = {};

for (const [pageName, path] of Object.entries(PAGES)) {
  for (const [preset, config] of Object.entries(PRESETS)) {
    const samples = [];
    let failing = [];
    for (let run = 0; run < runs; run++) {
      const chrome = await launch({ chromePath: chromium.executablePath(), chromeFlags: ['--window-position=0,0', '--disable-backgrounding-occluded-windows'] });
      try {
        const { lhr } = await lighthouse(`${base}${path}`, { port: chrome.port, output: 'json', logLevel: 'error' }, config);
        const a = lhr.audits;
        samples.push({
          performance: Math.round(lhr.categories.performance.score * 100),
          accessibility: Math.round(lhr.categories.accessibility.score * 100),
          bestPractices: Math.round(lhr.categories['best-practices'].score * 100),
          seo: Math.round(lhr.categories.seo.score * 100),
          fcp: Math.round(a['first-contentful-paint'].numericValue),
          lcp: Math.round(a['largest-contentful-paint'].numericValue),
          tbt: Math.round(a['total-blocking-time'].numericValue),
          cls: Math.round(a['cumulative-layout-shift'].numericValue * 1000) / 1000,
          si: Math.round(a['speed-index'].numericValue),
          bytes: Math.round(a['total-byte-weight'].numericValue / 1024),
        });
        // Audits that failed outright, outside the timing metrics (accessibility, console errors...).
        failing = Object.values(a).filter((x) => x.score !== null && x.score < 0.9 && x.scoreDisplayMode === 'binary')
          .map((x) => `${x.id}: ${x.title}`);
      } finally {
        await chrome.kill();
      }
    }
    const keys = Object.keys(samples[0]);
    results[`${pageName} · ${preset}`] = { ...Object.fromEntries(keys.map((k) => [k, median(samples.map((s) => s[k]))])), failing, samples };
    console.log(`${pageName} · ${preset}:`, JSON.stringify(results[`${pageName} · ${preset}`], (k, v) => (k === 'samples' ? undefined : v)));
  }
}
await server?.close();

await mkdir(join(RESULTS, label), { recursive: true });
await writeFile(join(RESULTS, label, 'lighthouse.json'), JSON.stringify(results, null, 1));
const out = join(ROOT, 'scripts', 'perf', 'reports');
await mkdir(out, { recursive: true });
const rows = Object.entries(results).map(([name, r]) =>
  `| ${name} | ${r.performance} | ${r.accessibility} | ${r.bestPractices} | ${r.seo} | ${r.fcp} | ${r.lcp} | ${r.tbt} | ${r.cls} | ${r.si} | ${r.bytes} |`);
const failing = Object.entries(results).flatMap(([name, r]) => r.failing.map((f) => `- ${name}: ${f}`));
await writeFile(join(out, `${label}-lighthouse.md`), [
  `# Lighthouse: ${label}`, '', `Median of ${runs} runs each.`, '',
  '| Page · preset | Performance | Accessibility | Best practices | SEO | FCP (ms) | LCP (ms) | TBT (ms) | CLS | Speed index (ms) | Transfer (KB) |',
  '|---|---|---|---|---|---|---|---|---|---|---|', ...rows, '', 'Failed audits:', ...(failing.length ? failing : ['- none']), '',
].join('\n'));
