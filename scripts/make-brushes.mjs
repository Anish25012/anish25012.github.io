// Generates the hand-painted brush strokes used behind the hero name, as WebP files
// with alpha in public/hero/brush/. They are used as CSS mask images, so their colour comes
// from CSS. Seeded, so re-running gives identical files.
//
// A stroke is a centre line with a width that swells and tapers like a loaded brush,
// built from many thin bristle strands. Towards the end of the stroke the brush runs
// dry: strands thin out and break into gaps, which gives the dry-brush texture.
//
//   node scripts/make-brushes.mjs

import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'hero', 'brush');

function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let x = Math.imul(seed ^ (seed >>> 15), seed | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth 1-D noise in 0..1. */
function noise1(rand, n = 32) {
  const v = Array.from({ length: n + 1 }, rand);
  return (t) => {
    const x = Math.min(0.9999, Math.max(0, t)) * n, i = Math.floor(x), f = x - i;
    const s = f * f * (3 - 2 * f);
    return v[i] * (1 - s) + v[i + 1] * s;
  };
}

/**
 * @param spec.path     t (0..1) → [x, y] centre line
 * @param spec.width    t → full width at that point (before bristle gaps)
 * @param spec.dryFrom  where (0..1) the brush starts to run dry
 */
function stroke(spec) {
  const rand = rng(spec.seed);
  const strands = spec.strands ?? 90;
  const steps = spec.steps ?? 220;
  const paths = [];
  for (let s = 0; s < strands; s++) {
    const lane = (s + 0.5) / strands - 0.5;          // −0.5..0.5 across the brush
    const wobble = noise1(rand, 12);
    const gaps = noise1(rand, 48);
    const thickness = 0.6 + rand() * 0.9;
    // Edge strands run dry sooner.
    const dry = spec.dryFrom - Math.abs(lane) * 0.35 + (rand() - 0.5) * 0.12;
    let top = [], bottom = [];
    const flush = () => {
      if (top.length > 2) paths.push('M' + [...top, ...bottom.reverse()].map((p) => p.map((v) => v.toFixed(1)).join(',')).join('L') + 'Z');
      top = []; bottom = [];
    };
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const dryness = Math.max(0, (t - dry) / (1 - dry));
      if (dryness > 0 && gaps(t) < dryness * 0.9) { flush(); continue; }
      const [x, y] = spec.path(t);
      const [x2, y2] = spec.path(Math.min(1, t + 0.002));
      const [x1, y1] = spec.path(Math.max(0, t - 0.002));
      const len = Math.hypot(x2 - x1, y2 - y1) || 1;
      const nx = -(y2 - y1) / len, ny = (x2 - x1) / len;
      const w = spec.width(t);
      const off = lane * w + (wobble(t) - 0.5) * w * 0.06;
      const half = (w / strands) * thickness * (1 - dryness * 0.6);
      top.push([x + nx * (off - half), y + ny * (off - half)]);
      bottom.push([x + nx * (off + half), y + ny * (off + half)]);
    }
    flush();
  }
  return paths;
}

function svg(w, h, paths, rough) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
<filter id="r" x="-5%" y="-20%" width="110%" height="140%">
<feTurbulence type="fractalNoise" baseFrequency="${rough}" numOctaves="2" seed="4"/>
<feDisplacementMap in="SourceGraphic" scale="5"/>
</filter>
<path filter="url(#r)" d="${paths.join('')}"/>
</svg>
`;
}

/** Swells quickly where the brush lands, holds, then tapers off. */
// The landing is a rounded press (a quarter circle), not a point.
const swell = (max, land = 0.08, lift = 0.75) => (t) => {
  const press = t < land ? Math.sqrt(Math.max(0, 1 - (1 - t / land) ** 2)) * 0.85 + 0.15 : 1;
  const tail = t < lift ? 1 : 1 - 0.8 * ((t - lift) / (1 - lift)) ** 1.4;
  return max * press * tail;
};

const brushes = {
  // A: a confident underline, rising slightly to the right.
  underline: svg(1000, 140, stroke({
    seed: 11, dryFrom: 0.62,
    path: (t) => [30 + t * 940, 92 - 26 * t + 10 * Math.sin(t * Math.PI)],
    width: swell(46, 0.06, 0.7),
  }), '0.012 0.06'),
  // B: a broad ink wash laid behind the name.
  wash: svg(1100, 300, stroke({
    seed: 23, dryFrom: 0.55, strands: 140,
    path: (t) => [40 + t * 1020, 170 - 30 * t - 18 * Math.sin(t * Math.PI)],
    width: swell(180, 0.05, 0.62),
  }), '0.01 0.05'),
  // C: a long, thin stroke sweeping through the name at a slight angle.
  sweep: svg(1200, 200, stroke({
    seed: 37, dryFrom: 0.5, strands: 60,
    path: (t) => [20 + t * 1160, 150 - 100 * t + 22 * Math.sin(t * Math.PI * 1.1)],
    width: swell(26, 0.04, 0.55),
  }), '0.015 0.08'),
};

mkdirSync(OUT, { recursive: true });
for (const [name, content] of Object.entries(brushes)) {
  // Rasterised once here: the SVG has thousands of strands and is slow to draw in a page.
  const file = join(OUT, `${name}.webp`);
  await sharp(Buffer.from(content), { density: 108 }).webp({ quality: 80, alphaQuality: 85 }).toFile(file);
  console.log(`${name}.webp`);
}
