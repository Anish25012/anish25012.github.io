// Screenshots of every stop for several versions of the site, and side-by-side sheets.
//
//   node scripts/perf/shots.mjs --label look --variants "full=quality=full&scale=1,lite=quality=lite&scale=1,lite60=quality=lite&scale=0.6"
//        [--compose] [--modes day,night] [--pairs full:lite60,lite:lite60] [--dist folder] [--profile desktop|mobile] [--stops top,stealth]
//
// A variant is name=query string; "@folder" after the query serves another build for it
// (say "before=quality=lite@perf-results/dist-baseline"). Each pair becomes one picture per
// stop and mode: the two whole frames, and a strip cut from the middle at full size so
// sharpness can be judged. Output: perf-results/<label>/shots/.
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { RESULTS, STOPS, launch, openPage, serve, sleep } from './lib.mjs';

const args = Object.fromEntries(process.argv.slice(2).join(' ').split('--').filter(Boolean).map((a) => {
  const [k, ...v] = a.trim().split(/\s+/);
  return [k, v.join(' ').replace(/^"|"$/g, '') || true];
}));
const label = args.label ?? 'shots';
const profile = args.profile ?? 'desktop';
const modes = String(args.modes ?? 'day,night').split(',');
const wanted = String(args.stops ?? ['top', ...STOPS].join(',')).split(',');
const variants = String(args.variants ?? 'site=').split(',').map((v) => {
  const [name, ...rest] = v.split('=');
  const [query, folder] = rest.join('=').split('@');
  return { name, query, folder };
});
const pairs = typeof args.pairs === 'string' ? args.pairs.split(',').map((p) => p.split(':')) : [];
const out = join(RESULTS, label, 'shots');
await mkdir(out, { recursive: true });

// --compose: only build the pair sheets from screenshots already taken.
const browser = args.compose ? null : await launch('chromium', { gpu: args.gpu });
for (const variant of args.compose ? [] : variants) {
  const server = await serve(0, variant.folder ?? (typeof args.dist === 'string' ? args.dist : undefined));
  for (const mode of modes) {
    const { context, page } = await openPage(browser, 'chromium', profile);
    page.setDefaultTimeout(120_000);
    // A return visit (the quick ink), in the chosen light.
    await context.addInitScript((m) => { localStorage.setItem('aj-portfolio-mode', m); localStorage.setItem('aj-ink-seen', '1'); }, mode);
    await page.goto(`${server.url}/?${variant.query}`);
    await page.waitForFunction(() => document.querySelector('[data-stop][data-ready]:not([data-hero])') && document.documentElement.dataset.ink === 'done');
    await sleep(3000);
    for (const stop of ['top', ...STOPS]) {
      if (stop !== 'top') {
        await page.keyboard.press('PageDown');
        await page.waitForFunction((id) => document.documentElement.dataset.stop === id && document.getElementById(id)?.hasAttribute('data-shown'), stop);
        await sleep(4000);
      }
      if (wanted.includes(stop)) await page.screenshot({ path: join(out, `${variant.name}-${mode}-${stop}.png`) });
    }
    await context.close();
    console.log(`${variant.name} ${mode}: done`);
  }
  await server.close();
}
await browser?.close();

const caption = (text, width) => Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="40"><rect width="100%" height="100%" fill="#16121c"/>`
  + `<text x="14" y="27" font-family="Segoe UI, Arial, sans-serif" font-size="20" fill="#f4e9d8">${text}</text></svg>`);

for (const [a, b] of pairs) {
  for (const mode of modes) {
    for (const stop of wanted) {
      const files = [a, b].map((name) => join(out, `${name}-${mode}-${stop}.png`));
      const meta = await sharp(files[0]).metadata();
      const half = Math.round(meta.width / 2);
      const small = Math.round((meta.height * half) / meta.width);
      // A strip from the middle of the picture at full size, the same place in both.
      const strip = { left: Math.round(meta.width * 0.25), top: Math.round(meta.height * 0.3), width: half, height: Math.min(360, Math.round(meta.height * 0.4)) };
      const parts = [];
      for (const [i, file] of files.entries()) {
        parts.push({ input: await sharp(caption(`${[a, b][i]} · ${mode} · ${stop}`, half)).png().toBuffer(), left: i * half, top: 0 });
        parts.push({ input: await sharp(file).resize(half, small).png().toBuffer(), left: i * half, top: 40 });
        parts.push({ input: await sharp(caption(`${[a, b][i]} · detail at full size`, half)).png().toBuffer(), left: i * half, top: 40 + small });
        parts.push({ input: await sharp(file).extract(strip).png().toBuffer(), left: i * half, top: 80 + small });
      }
      await sharp({ create: { width: half * 2, height: 80 + small + strip.height, channels: 3, background: '#16121c' } })
        .composite(parts).jpeg({ quality: 92 }).toFile(join(out, `pair-${a}-vs-${b}-${mode}-${stop}.jpg`));
    }
  }
  console.log(`pair ${a} vs ${b}: written`);
}
