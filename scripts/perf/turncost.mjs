// Page-turn check: the style work a single page turn costs at the click, and the longest
// gap between frames while the page turns (ms). With --cpu 4 the processor is slowed four
// times, as in the cpu4 profile. Fails (exit 1) if any prepared turn costs more than --max
// (default 30, or 30 times --cpu). Usage:
//   node scripts/perf/turncost.mjs [distFolder] [--max 30] [--cpu 4]
import { launch, openPage, serve, sleep } from './lib.mjs';
const server = await serve(0, process.argv[2]?.startsWith('--') ? undefined : process.argv[2]); const browser = await launch('chromium');
const { context, page } = await openPage(browser, 'chromium', 'desktop');
await context.addInitScript(() => { localStorage.setItem('aj-ink-seen', '1'); });
await page.goto(`${server.url}/?quality=lite&scale=0.6#stealth`);
await page.waitForFunction(() => document.querySelector('#stealth [data-book]')?.hasAttribute('data-open'), null, { timeout: 120000 });
await sleep(3000);
const flag = (name) => (process.argv.includes(name) ? Number(process.argv[process.argv.indexOf(name) + 1]) : 0);
const cpu = flag('--cpu') || 1;
const max = flag('--max') || 30 * cpu;
if (cpu > 1) await (await context.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: cpu });
let worst = 0, worstAny = 0, worstGap = 0;
for (const which of ['next', 'next', 'next', 'prev', 'next']) {
  const r = await page.evaluate(async (which) => {
    const b = document.querySelector('#stealth [data-book]');
    const before = { prepared: b.querySelectorAll('[data-book-prepared]').length, nearby: b.querySelectorAll('[data-nearby]').length };
    const a = performance.now(); b.querySelector(`[data-book-${which}]`).click(); const c = performance.now(); void document.body.offsetWidth; const d = performance.now();
    // The frames of the turn itself (1.4 s): the longest wait between two of them.
    let gap = 0, last = performance.now();
    await new Promise((done) => { const tick = (now) => { gap = Math.max(gap, now - last); last = now; if (now - d < 1400) requestAnimationFrame(tick); else done(); }; requestAnimationFrame(tick); });
    return { ...before, handler: +(c - a).toFixed(1), flush: +(d - c).toFixed(1), gap: +gap.toFixed(1) };
  }, which);
  console.log(which, JSON.stringify(r));
  if (r.prepared) worst = Math.max(worst, r.handler + r.flush);
  worstAny = Math.max(worstAny, r.handler + r.flush); worstGap = Math.max(worstGap, r.gap);
  await sleep(2500);
}
await browser.close(); await server.close();
console.log(`cpu x${cpu}: worst prepared turn ${worst.toFixed(1)} ms (limit ${max}), worst of all turns ${worstAny.toFixed(1)} ms, longest frame gap in a turn ${worstGap.toFixed(1)} ms`);
if (!worst || worst > max) process.exit(1);
