// Page-turn check: the style work a single page turn costs at the click (unthrottled ms).
// Fails (exit 1) if any prepared turn costs more than --max (default 30). Usage:
//   node scripts/perf/turncost.mjs [distFolder] [--max 30]
import { launch, openPage, serve, sleep } from './lib.mjs';
const server = await serve(0, process.argv[2]?.startsWith('--') ? undefined : process.argv[2]); const browser = await launch('chromium');
const { context, page } = await openPage(browser, 'chromium', 'desktop');
await context.addInitScript(() => { localStorage.setItem('aj-ink-seen', '1'); });
await page.goto(`${server.url}/?quality=lite&scale=0.6#stealth`);
await page.waitForFunction(() => document.querySelector('#stealth [data-book]')?.hasAttribute('data-open'), null, { timeout: 120000 });
await sleep(3000);
const max = Number(process.argv[process.argv.indexOf('--max') + 1]) || 30;
let worst = 0;
for (const which of ['next', 'next', 'next', 'prev', 'next']) {
  const r = await page.evaluate((which) => {
    const b = document.querySelector('#stealth [data-book]');
    const before = { prepared: b.querySelectorAll('[data-book-prepared]').length, nearby: b.querySelectorAll('[data-nearby]').length };
    const a = performance.now(); b.querySelector(`[data-book-${which}]`).click(); const c = performance.now(); void document.body.offsetWidth; const d = performance.now();
    return { ...before, handler: +(c - a).toFixed(1), flush: +(d - c).toFixed(1) };
  }, which);
  console.log(which, JSON.stringify(r));
  if (r.prepared) worst = Math.max(worst, r.handler + r.flush);
  await sleep(2500);
}
await browser.close(); await server.close();
console.log(`worst prepared turn: ${worst.toFixed(1)} ms (limit ${max})`);
if (!worst || worst > max) process.exit(1);
