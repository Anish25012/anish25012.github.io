// Do the films still meet where they join? For every clip that lands in the grove: its last
// frame against the first frame of the resting scene it lands on, and against that scene's
// still; for every clip that leaves a stop or the opening: its first frame against that scene
// (a way back to the opening shows the opening from its first frame, so it is compared with
// the opening). The colour
// difference is measured cell by cell over a 16 by 8 grid (CIE Lab, the distance between the
// cells' mean colours), so a shift in one part of the picture shows as well as an overall one.
//   node scripts/record/joins.mjs [--dir public/recorded] [--looks day,night,split]
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ffmpeg from 'ffmpeg-static';
import sharp from 'sharp';
import { ROOT } from '../perf/lib.mjs';
import { arg } from './plan.mjs';

const DIR = arg('dir', join(ROOT, 'public', 'recorded')); const LOOKS = arg('looks', 'day,night,split').split(',');
const work = mkdtempSync(join(tmpdir(), 'joins-'));
const lab = (r, g, b) => {
  const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const R = lin(r), G = lin(g), B = lin(b); const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const X = f((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047), Y = f(0.2126 * R + 0.7152 * G + 0.0722 * B), Z = f((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883);
  return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)];
};
const cache = new Map();
/** A picture's 16 by 8 cells, each as its mean colour. */
async function cells(file, which) {
  const key = `${file}|${which}`; if (cache.has(key)) return cache.get(key);
  let src = file;
  if (file.endsWith('.mp4')) {
    src = join(work, `${cache.size}.png`);
    execFileSync(ffmpeg, ['-y', '-v', 'error', ...(which === 'last' ? ['-sseof', '-0.2'] : []), '-i', file, ...(which === 'last' ? ['-update', '1'] : ['-frames:v', '1']), '-vf', 'scale=in_range=tv:out_range=pc:in_color_matrix=bt709,format=rgb24', src]);
  }
  // (Averaged in the picture's own numbers, as the eye does at a distance.)
  const { data } = await sharp(src).removeAlpha().resize(16, 8, { fit: 'fill', kernel: 'cubic' }).raw().toBuffer({ resolveWithObject: true });
  const out = []; for (let i = 0; i < data.length; i += 3) out.push(lab(data[i], data[i + 1], data[i + 2]));
  cache.set(key, out); return out;
}
const apart = (a, b) => { const d = a.map((c, i) => Math.hypot(c[0] - b[i][0], c[1] - b[i][1], c[2] - b[i][2])); return { mean: d.reduce((s, v) => s + v, 0) / d.length, worst: Math.max(...d) }; };

let bad = 0;
for (const look of LOOKS) {
  const rows = [];
  for (const file of readdirSync(join(DIR, look)).filter((f) => /^m-\d-\d.*\.mp4$/.test(f)).sort()) {
    const [, from, to, theme] = /^m-(\d)-(\d)(?:-(day|night))?\.mp4$/.exec(file); const scenes = theme ?? look;
    const clip = join(DIR, look, file);
    if (to !== '0') {
      const scene = join(DIR, scenes, `stop-${to}.mp4`); const still = join(DIR, scenes, `stop-${to}.webp`);
      if (existsSync(scene)) rows.push({ what: `${file} lands on stop-${to}`, ...apart(await cells(clip, 'last'), await cells(scene, 'first')) });
      if (existsSync(still)) rows.push({ what: `${file} lands on stop-${to}'s still`, ...apart(await cells(clip, 'last'), await cells(still, 'first')) });
    }
    const opening = from === '0' || to === '0';
    const start = opening ? join(DIR, look, 'hero.mp4') : join(DIR, scenes, `stop-${from}.mp4`);
    if (existsSync(start)) rows.push({ what: `${file} ${to === '0' ? 'begins at' : 'leaves'} ${opening ? 'the opening' : `stop-${from}`}`, leaving: true, ...apart(await cells(clip, 'first'), await cells(start, 'first')) });
  }
  const land = rows.filter((r) => !r.leaving); const leave = rows.filter((r) => r.leaving);
  const top = (list) => [...list].sort((a, b) => b.worst - a.worst).slice(0, 3).map((r) => `${r.what} (mean ${r.mean.toFixed(2)}, worst cell ${r.worst.toFixed(2)})`).join('; ');
  const avg = (list) => (list.reduce((s, r) => s + r.mean, 0) / (list.length || 1)).toFixed(2);
  console.log(`${look}: ${land.length} landings, mean difference ${avg(land)}; furthest apart: ${top(land)}`);
  console.log(`${look}: ${leave.length} departures (the scene may be anywhere in its loop), mean difference ${avg(leave)}; furthest apart: ${top(leave)}`);
  bad += land.filter((r) => r.mean > 2.5).length;
}
rmSync(work, { recursive: true, force: true });
// (As first recorded and approved, landings differ by 1.0 to 1.2 on average and 1.8 at most: the film's own grain and packing.)
if (bad) console.log(`\n${bad} landing(s) differ by more than 2.5 on average.`);
process.exit(bad ? 1 : 0);
