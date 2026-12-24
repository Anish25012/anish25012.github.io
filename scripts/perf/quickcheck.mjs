// One quick pass over every move in recorded mode, once each way, day and night (and the
// first visit's split look from the opening): is anything broken? A missing clip, a blank
// scene, the wrong stop on show, a book that does not open, an error on the page.
//   node scripts/perf/quickcheck.mjs [--dist dist] [--modes day,night,split] [--out <folder for the pictures>]
import { chromium } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { RESULTS, ROOT, serve, sleep } from './lib.mjs';

const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? fallback : process.argv[i + 1]; };
const DIST = arg('dist', 'dist'); const MODES = arg('modes', 'day,night,split').split(','); const OUT = arg('out', join(RESULTS, 'quick'));
const IDS = ['top', 'stealth', 'aurora', 'java-marking-system', 'skills', 'contact'];
const tracks = JSON.parse(readFileSync(resolve(ROOT, DIST, 'recorded', 'tracks.json'), 'utf8'));
mkdirSync(OUT, { recursive: true });

/** Every ordered pair of the six stations once, as one walk that starts and ends at the opening. */
function walk() {
  const left = new Map(); for (let a = 0; a < 6; a++) left.set(a, [0, 1, 2, 3, 4, 5].filter((b) => b !== a).reverse());
  const stack = [0]; const path = [];
  while (stack.length) { const at = stack.at(-1); const next = left.get(at).pop(); if (next === undefined) path.push(stack.pop()); else stack.push(next); }
  return path.reverse();
}

const server = await serve(0, DIST);
const browser = await chromium.launch({ channel: 'chrome', headless: false, args: ['--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
const problems = []; const rows = [];
const state = (page) => page.evaluate(() => {
  const playing = (sel) => [...document.querySelectorAll(sel)].filter((v) => !v.paused && !v.ended);
  const seen = [...document.querySelectorAll('.recorded__set video')].filter((v) => v.checkVisibility({ visibilityProperty: true }) && Number(getComputedStyle(v).opacity) > 0.98);
  // Is there a picture on show, and is it more than one flat colour?
  const rough = (v) => {
    if (!v || v.readyState < 2) return -1;
    const c = document.createElement('canvas'); c.width = 32; c.height = 16; const g = c.getContext('2d'); g.drawImage(v, 0, 0, 32, 16);
    const d = g.getImageData(0, 0, 32, 16).data; let sum = 0; let sq = 0; const n = d.length / 4;
    for (let i = 0; i < d.length; i += 4) { const y = (d[i] + d[i + 1] + d[i + 2]) / 3; sum += y; sq += y * y; }
    return Math.round(Math.sqrt(Math.max(0, sq / n - (sum / n) ** 2)));
  };
  const hero = playing('video.recorded__hero')[0] ?? null;
  const shown = [...document.querySelectorAll('[data-stop][data-shown]')].map((el) => el.id);
  return {
    at: document.documentElement.dataset.at, stage: document.documentElement.dataset.stage,
    heroes: playing('video.recorded__hero').length, loops: playing('.recorded__set video').length, clips: playing('video.recorded__move').length,
    seen: seen.map((v) => new URL(v.currentSrc || v.src).pathname.split('/').slice(-2).join('/')),
    contrast: rough(seen[0] ?? hero), shown,
    open: shown.map((id) => { const b = document.querySelector(`#${CSS.escape(id)} [data-book]`); return b ? b.hasAttribute('data-open') : null; }),
    moves: window.recordedMoves ?? [],
  };
});

for (const mode of MODES) {
  const context = await browser.newContext({ viewport: { width: 1680, height: 900 } });
  await context.addInitScript((m) => { localStorage.setItem('aj-ink-seen', '1'); if (m !== 'split') localStorage.setItem('aj-portfolio-mode', m); }, mode);
  const steps = mode === 'split' ? null : walk();
  const legs = mode === 'split' ? [1, 2, 3, 4, 5].map((n) => [0, n]) : steps.slice(1).map((to, i) => [steps[i], to]);
  let page = null;
  const open = async () => {
    if (page) await page.close();
    page = await context.newPage();
    page.on('pageerror', (e) => problems.push(`${mode}: page error: ${String(e).slice(0, 200)}`));
    page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) problems.push(`${mode}: console error: ${m.text().slice(0, 200)}`); });
    await page.goto(`${server.url}/?quality=recorded&debug`);
    await page.waitForFunction(() => window.stageReady?.(), null, { timeout: 60000 });
    await page.waitForFunction(() => document.documentElement.dataset.ink === 'done', null, { timeout: 60000 });
    await sleep(1500);
  };
  if (mode !== 'split') await open();
  for (const [from, to] of legs) {
    if (mode === 'split') await open();
    const name = `${mode} ${from}>${to}`; const bad = (what) => problems.push(`${name}: ${what}`);
    const before = (await state(page)).moves.length;
    if (to === 0) { await page.evaluate(() => document.activeElement?.blur()); await page.keyboard.press('Home'); }
    else await page.locator(`[data-stop-bar] a[href="#${IDS[to]}"]`).click();
    // At rest there: the stop's loop alone (or the opening's), and the move written down.
    const rested = await page.waitForFunction(([id, n, was]) => {
      const playing = (sel) => [...document.querySelectorAll(sel)].filter((v) => !v.paused && !v.ended).length;
      return document.documentElement.dataset.at === id && playing('video.recorded__move') === 0 && (n === 0 ? playing('video.recorded__hero') === 1 : playing('.recorded__set video') === 1) && (window.recordedMoves ?? []).length > was;
    }, [IDS[to], to, before], { timeout: 15000 }).then(() => true, () => false);
    if (!rested) bad('did not come to rest at its stop within 15 s');
    await sleep(to === 0 ? 900 : 2600); // (the book has opened by then: 1.3 s to arrive, 1.15 s for the cover)
    const s = await state(page);
    const played = s.moves.slice(before).find((m) => m.from === from && m.to === to && m.kind !== 'followed' && m.kind !== 'stalled');
    const length = played ? tracks.lengths[played.key] : null;
    if (!played) bad(`its clip did not play (written down instead: ${JSON.stringify(s.moves.slice(before).map((m) => [m.kind, m.key]))})`);
    else {
      const want = mode === 'split' ? new RegExp(`^split/m-${from}-${to}-(day|night)$`) : new RegExp(`^${mode}/m-${from}-${to}$`);
      if (!want.test(played.key)) bad(`played ${played.key}`);
      if (!length) bad(`no length for ${played.key}`);
      else if (played.lastFrame < length.frames - 8 || played.firstFrame > 6) bad(`clip shown from frame ${played.firstFrame} to ${played.lastFrame} of ${length.frames}`);
      if (played.unshown > (length?.frames ?? 150) * 0.1) bad(`${played.unshown} frames not shown`);
    }
    if (s.at !== IDS[to]) bad(`the page says it is at ${s.at}`);
    if (s.stage !== (to === 0 ? 'hero' : 'world')) bad(`stage ${s.stage}`);
    if (to === 0) { if (s.shown.length) bad(`a stop's page is on show at the opening: ${s.shown}`); if (s.seen.length && s.loops) bad('a stop loop is playing at the opening'); }
    else {
      if (s.shown.length !== 1 || s.shown[0] !== IDS[to]) bad(`on show: ${JSON.stringify(s.shown)}`);
      if (s.open[0] === false) bad('its book has not opened');
      if (s.seen.length !== 1 || !/stop-/.test(s.seen[0] ?? '') || !s.seen[0].endsWith(`stop-${to}.mp4`)) bad(`the picture on show is ${JSON.stringify(s.seen)}`);
      else if (mode !== 'split' && !s.seen[0].startsWith(mode)) bad(`the picture on show is ${s.seen[0]}`);
    }
    if (s.contrast >= 0 && s.contrast < 6) bad(`the picture is one flat colour (contrast ${s.contrast})`);
    if (s.contrast < 0) bad('no picture on show');
    await page.screenshot({ path: join(OUT, `${mode}-${from}-${to}.jpg`), type: 'jpeg', quality: 60, scale: 'css' });
    rows.push({ move: name, key: played?.key ?? null, unshown: played?.unshown ?? null, startMs: played?.startMs ?? null, shown: s.shown, open: s.open, seen: s.seen, contrast: s.contrast });
    console.log(`${name}: ${played ? played.key : 'NO CLIP'}; on show ${s.shown.join(',') || 'the opening'}${s.open[0] === true ? ', book open' : ''}; picture ${s.seen[0] ?? 'opening'} (contrast ${s.contrast})`);
  }
  await context.close();
}
writeFileSync(join(OUT, 'result.json'), JSON.stringify({ problems, rows }, null, 1));
console.log(problems.length ? `\nPROBLEMS (${problems.length}):\n${problems.join('\n')}` : `\nNO PROBLEMS in ${rows.length} moves`);
await browser.close(); await server.close();
process.exit(problems.length ? 1 : 0);
