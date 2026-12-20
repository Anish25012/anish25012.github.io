// Downloads the hero's 3D assets from Poly Haven (all CC0), shrinks them for the
// web, and writes CREDITS.md from Poly Haven's own author data.
//
//   npm run assets            download (cached in assets-src/) and rebuild public/hero/
//   npm run assets -- --skip-download   rebuild from the cache only
//
// Raw downloads stay in assets-src/ (git-ignored). Only the optimised files in
// public/hero/ are committed.

import { execFileSync } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import sharp from 'sharp';
import { FloatType } from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { NodeIO } from '@gltf-transform/core';
import { KHRONOS_EXTENSIONS } from '@gltf-transform/extensions';
import { prune } from '@gltf-transform/functions';
import { thinFoliage } from './lib/thin-tree.mjs';

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const SRC = join(ROOT, 'assets-src');
const OUT = join(ROOT, 'public', 'hero');
const API = 'https://api.polyhaven.com';
const UA = { 'User-Agent': 'portfolio-asset-fetch/1.0' };
const skipDownload = process.argv.includes('--skip-download');
/** Rebuild only the named model from its download, e.g. --only-model=modular_wooden_pier. */
const onlyModel = process.argv.find((a) => a.startsWith('--only-model='))?.split('=')[1];
/** Rebuild only the sky crops from the downloaded HDRs (implies --skip-download). */
const onlySky = process.argv.includes('--only-sky');

/** Models: Poly Haven id, how hard to simplify, and the texture size to keep. */
const MODELS = [
  { id: 'jacaranda_tree', role: 'Cherry tree (leaves thinned and tinted to blossom pink)', simplify: 0.4, texture: 1024, prepare: (g) => prepareTree(g, 'jacaranda_tree', { leaves: 0.1, leavesGrow: 1.8, branches: 0.1 }) },
  // The sakura world's great old tree: a gnarled trunk under a wide, low canopy.
  { id: 'island_tree_02', role: 'Great old sakura in the sakura world (leaves thinned and tinted to blossom pink)', simplify: 0.35, texture: 1024, prepare: (g) => prepareTree(g, 'island_tree_02', { leaves: 0.08, leavesGrow: 2, branches: 0.12 }) },
  { id: 'modular_wooden_pier', role: 'Jetty (tall frame removed)', simplify: 0.5, texture: 1024, prepare: preparePier },
  { id: 'wooden_lantern_01', role: 'Hanging lantern on the jetty', simplify: 0.6, texture: 512 },
  { id: 'mountainside', role: 'Cliff on the near shore', simplify: 0.12, texture: 1024 },
  { id: 'rock_moss_set_01', role: 'Shoreline rocks', simplify: 0.3, texture: 512 },
  { id: 'shrub_02', role: 'Shoreline shrubs', simplify: 0.5, texture: 512 },
];

/** Skies: a full 1k HDR for lighting, plus a sharp cropped band of the 8k HDR for the visible sky. */
const SKIES = [
  // Exposure scales the HDR before the Reinhard curve. Keep it low: bright areas near
  // the top of the curve get few 8-bit levels and band when the shader undoes it.
  { id: 'kloppenheim_06_puresky', role: 'Dawn sky (day)', key: 'day', exposure: 0.5 },
  { id: 'qwantani_moonrise_puresky', role: 'Moonrise sky (night)', key: 'night', exposure: 1.0 },
];

/** Ground textures for the terrain shader. */
const TEXTURES = [
  { id: 'aerial_grass_rock', role: 'Shore and hillside ground', maps: ['diff', 'nor_gl', 'arm'] },
  { id: 'rocky_terrain_02', role: 'Mountain rock', maps: ['diff', 'nor_gl', 'arm'] },
];

/** The visible sky band: width as a fraction of the full panorama, and elevation limits in degrees. */
const SKY_CROP = { width: 0.32, top: 42, bottom: -8 };

async function json(url) {
  const res = await fetch(url, { headers: UA });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
}

async function download(url, file) {
  if (existsSync(file)) return;
  mkdirSync(dirname(file), { recursive: true });
  const res = await fetch(url, { headers: UA });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  await pipeline(Readable.fromWeb(res.body), createWriteStream(file + '.part'));
  renameSync(file + '.part', file);
  console.log('  downloaded', file.slice(ROOT.length));
}

function gltfTransform(args) {
  execFileSync(process.execPath, [join(ROOT, 'node_modules', '@gltf-transform', 'cli', 'bin', 'cli.js'), ...args], { stdio: 'inherit' });
}

async function fetchModel(m) {
  const dir = join(SRC, 'models', m.id);
  const gltf = join(dir, `${m.id}.gltf`);
  if (!skipDownload) {
    const files = await json(`${API}/files/${m.id}`);
    const entry = files.gltf['1k'].gltf;
    await download(entry.url, gltf);
    for (const [rel, f] of Object.entries(entry.include ?? {})) await download(f.url, join(dir, rel));
  }
  const input = m.prepare ? await m.prepare(gltf) : gltf;
  const out = join(OUT, 'models', `${m.id}.glb`);
  mkdirSync(dirname(out), { recursive: true });
  gltfTransform(['optimize', input, out,
    '--compress', 'meshopt',
    '--texture-compress', 'webp',
    '--texture-size', String(m.texture),
    '--simplify', 'true', '--simplify-ratio', String(m.simplify), '--simplify-error', '0.002',
  ]);
}

/**
 * The jetty kit includes a tall frame with a crossbar and a hanging rope loop
 * (node section_05), which reads as a gallows from the hero's camera. Drop it; the
 * deck sections keep their own short mooring posts.
 */
async function preparePier(gltf) {
  const io = new NodeIO().registerExtensions(KHRONOS_EXTENSIONS);
  const doc = await io.read(gltf);
  const frame = doc.getRoot().listNodes().find((n) => n.getName() === 'modular_wooden_pier_section_05');
  if (!frame) throw new Error('Jetty frame node not found; check the model');
  frame.getMesh()?.dispose();
  frame.dispose();
  await doc.transform(prune());
  const out = gltf.replace(/\.gltf$/, '.prepared.glb');
  await io.write(out, doc);
  return out;
}

/**
 * The jacaranda has a cherry tree's spreading shape but millions of leaf and twig cards
 * and green leaves. Keep a tenth of the leaf clusters (enlarged to keep the canopy full)
 * and of the fine twigs, cut the leaves out with alpha testing instead of slow blending,
 * and recolour the leaf texture to blossom pink by its brightness.
 */
async function prepareTree(gltf, id, keep) {
  const io = new NodeIO().registerExtensions(KHRONOS_EXTENSIONS);
  const doc = await io.read(gltf);
  for (const line of thinFoliage(doc, {
    [`${id}_leaves`]: { keep: keep.leaves, grow: keep.leavesGrow },
    [`${id}_branches`]: { keep: keep.branches, grow: 1 },
  })) console.log('  ' + line);
  const leaves = doc.getRoot().listMaterials().find((mat) => mat.getName() === `${id}_leaves`);
  leaves.setAlphaMode('MASK').setAlphaCutoff(0.4);
  const tex = leaves.getBaseColorTexture();
  const { data, info } = await sharp(Buffer.from(tex.getImage())).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  // Map each texel's brightness onto a blossom ramp: deep rose in shadow to pale pink.
  const lo = [196, 104, 132], hi = [255, 226, 234];
  for (let i = 0; i < data.length; i += 4) {
    const l = Math.min(1, (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 150);
    const t = Math.pow(l, 0.7);
    for (let k = 0; k < 3; k++) data[i + k] = Math.round(lo[k] + (hi[k] - lo[k]) * t);
  }
  tex.setImage(await sharp(data, { raw: info }).png().toBuffer()).setMimeType('image/png');
  const out = gltf.replace(/\.gltf$/, '.prepared.glb');
  await io.write(out, doc);
  return out;
}

/**
 * The environment maps only feed soft, image-based light (the water's mirror is a
 * separate render), so a small one looks the same and downloads ~10x faster.
 */
const ENV_WIDTH = 256;

/** Box-filters an equirectangular HDR down to `width` and writes it as flat RGBE. */
function writeSmallEnv(source, target, width) {
  const buf = readFileSync(source);
  const { width: W, height: H, data } = new HDRLoader().setDataType(FloatType)
    .parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  const f = W / width;
  const height = Math.round(H / f);
  const header = Buffer.from(`#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${height} +X ${width}\n`, 'ascii');
  const out = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const sum = [0, 0, 0];
    for (let dy = 0; dy < f; dy++) for (let dx = 0; dx < f; dx++) {
      // HDRLoader returns rows bottom-up; RGBE files list them top-down.
      const i = ((H - 1 - (y * f + dy)) * W + x * f + dx) * 4;
      for (let k = 0; k < 3; k++) sum[k] += data[i + k];
    }
    const rgb = sum.map((v) => v / (f * f));
    const max = Math.max(...rgb);
    const o = (y * width + x) * 4;
    if (max < 1e-32) continue;
    const e = Math.ceil(Math.log2(max * 1.000001));
    const scale = 256 / 2 ** e;
    for (let k = 0; k < 3; k++) out[o + k] = Math.min(255, Math.floor(rgb[k] * scale));
    out[o + 3] = e + 128;
  }
  writeFileSync(target, Buffer.concat([header, out]));
}

/**
 * Crops the band of sky the camera can see out of the 8k panorama, centred on the
 * brightest point (the sun or moon), and stores it as an 8-bit JPEG with a Reinhard
 * curve so the shader can undo it and get HDR values back for bloom.
 */
async function buildSky(s) {
  const hdr1k = join(SRC, 'sky', `${s.id}_1k.hdr`);
  const hdr8k = join(SRC, 'sky', `${s.id}_8k.hdr`);
  if (!skipDownload && !onlySky) {
    const files = await json(`${API}/files/${s.id}`);
    await download(files.hdri['1k'].hdr.url, hdr1k);
    await download(files.hdri['8k'].hdr.url, hdr8k);
  }
  mkdirSync(join(OUT, 'sky'), { recursive: true });
  writeSmallEnv(hdr1k, join(OUT, 'sky', `${s.key}_env.hdr`), ENV_WIDTH);

  const loader = new HDRLoader().setDataType(FloatType);
  const buf = readFileSync(hdr8k);
  const { width: W, height: H, data } = loader.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  // HDRLoader returns rows bottom-up (flipped for WebGL); row H-1 is the top of the sky.
  const px = (x, y) => ((H - 1 - y) * W + x) * 4; // y counted from the top

  // The brightest pixel above the horizon is the sun or moon.
  let best = -1, bx = 0, by = 0;
  for (let y = 0; y < H / 2; y += 2) for (let x = 0; x < W; x += 2) {
    const i = px(x, y);
    const l = data[i] * 0.2126 + data[i + 1] * 0.7152 + data[i + 2] * 0.0722;
    if (l > best) { best = l; bx = x; by = y; }
  }
  const sunU = bx / W;
  const sunElevation = (0.5 - by / H) * 180;

  const cw = Math.round(W * SKY_CROP.width);
  const y0 = Math.round((0.5 - SKY_CROP.top / 180) * H);
  const y1 = Math.round((0.5 - SKY_CROP.bottom / 180) * H);
  const ch = y1 - y0;
  const x0 = Math.round(bx - cw / 2);
  const rgb = Buffer.alloc(cw * ch * 3);
  const enc = (v) => {
    const r = (v * s.exposure) / (1 + v * s.exposure); // Reinhard, undone in the shader
    const c = r <= 0.0031308 ? r * 12.92 : 1.055 * Math.pow(r, 1 / 2.4) - 0.055;
    return Math.max(0, Math.min(255, Math.round(c * 255)));
  };
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    const i = px(((x0 + x) % W + W) % W, y0 + y);
    const o = (y * cw + x) * 3;
    rgb[o] = enc(data[i]); rgb[o + 1] = enc(data[i + 1]); rgb[o + 2] = enc(data[i + 2]);
  }
  await sharp(rgb, { raw: { width: cw, height: ch, channels: 3 } })
    .jpeg({ quality: 88, chromaSubsampling: '4:4:4', mozjpeg: true })
    .toFile(join(OUT, 'sky', `${s.key}.jpg`));

  return {
    key: s.key, exposure: s.exposure, sunU, sunElevation,
    cropWidth: SKY_CROP.width, top: SKY_CROP.top, bottom: SKY_CROP.bottom, size: [cw, ch],
  };
}

async function fetchTexture(t) {
  const files = skipDownload ? null : await json(`${API}/files/${t.id}`);
  mkdirSync(join(OUT, 'textures'), { recursive: true });
  for (const map of t.maps) {
    const key = { diff: 'Diffuse', nor_gl: 'nor_gl', arm: 'arm' }[map];
    const raw = join(SRC, 'textures', `${t.id}_${map}_1k.jpg`);
    if (files) await download(files[key]['1k'].jpg.url, raw);
    await sharp(raw).webp({ quality: map === 'diff' ? 85 : 90 }).toFile(join(OUT, 'textures', `${t.id}_${map}.webp`));
  }
}

/** The Fonts section of the current CREDITS.md, so regenerating the assets keeps it. */
function existingFonts() {
  try {
    const text = readFileSync(join(ROOT, 'CREDITS.md'), 'utf8');
    const at = text.indexOf('## Fonts');
    return at < 0 ? null : text.slice(at).replace(/\n+$/, '').split('\n').concat('');
  } catch {
    return null;
  }
}

async function credits(entries) {
  const rows = [];
  for (const e of entries) {
    const info = await json(`${API}/info/${e.id}`);
    const authors = Object.keys(info.authors ?? {}).join(', ');
    rows.push(`| ${info.name} | ${e.role} | ${authors} | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | https://polyhaven.com/a/${e.id} |`);
  }
  writeFileSync(join(ROOT, 'CREDITS.md'), [
    '# Credits',
    '',
    'Every third-party asset used on this site, with its licence. All come from',
    '[Poly Haven](https://polyhaven.com) and are released under CC0 1.0 (public domain):',
    'free to use, change and publish, with no attribution required. They are credited here anyway.',
    '',
    'The files in `public/hero/` are reduced copies (simplified meshes, resized textures,',
    'a cropped band of each sky), made by `scripts/fetch-assets.mjs`.',
    '',
    '| Asset | Used as | Author(s) | Licence | Source |',
    '| --- | --- | --- | --- | --- |',
    ...rows,
    '',
    '## Made for this site',
    '',
    'The floating paper lanterns, the water, the far mountains, the fog and the sakura petals are',
    'modelled or generated in code in `src/hero/`, and are covered by this repository\'s licence.',
    '',
    // Keep the hand-written Fonts section (and anything after it) as it is.
    ...(existingFonts() ?? ['## Fonts', '']),
  ].join('\n'));
}

if (onlyModel) {
  const m = MODELS.find((x) => x.id === onlyModel);
  if (!m) throw new Error(`No model called ${onlyModel}`);
  await fetchModel(m);
  process.exit(0);
}
if (!onlySky) {
  console.log('Models');
  for (const m of MODELS) await fetchModel(m);
}
console.log('Skies');
const skies = [];
for (const s of SKIES) skies.push(await buildSky(s));
writeFileSync(join(OUT, 'sky', 'sky.json'), JSON.stringify(Object.fromEntries(skies.map((s) => [s.key, s])), null, 2) + '\n');
if (!onlySky) {
  console.log('Textures');
  for (const t of TEXTURES) await fetchTexture(t);
  console.log('Credits');
  await credits([...MODELS, ...SKIES, ...TEXTURES]);
}
console.log('Done');
