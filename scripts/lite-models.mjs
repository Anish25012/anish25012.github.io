// Lighter copies of the 3D models for the lite tier (phones and weak graphics cards),
// made from the full ones in public/hero/models (which are left as they are):
// textures at half size, trunks and other solid parts with fewer triangles (never the
// foliage cards), the same meshopt compression. Written to public/hero/models/lite/.
// A model is only written if its lighter copy is at least 15 per cent smaller.
//
//   node scripts/lite-models.mjs [--only jacaranda_tree]
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt, prune, simplifyPrimitive, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FULL = join(ROOT, 'public', 'hero', 'models');
const LITE = join(FULL, 'lite');
/** Per model: the longest texture side kept, and how many triangles of the solid parts. */
const PLAN = {
  jacaranda_tree: { texture: 512, triangles: 0.6 },
  island_tree_02: { texture: 512, triangles: 0.6 },
  modular_wooden_pier: { texture: 512, triangles: 1 },
  mountainside: { texture: 512, triangles: 1 },
  wooden_lantern_01: { texture: 256, triangles: 1 },
  rock_moss_set_01: { texture: 256, triangles: 1 },
  shrub_02: { texture: 256, triangles: 1 },
};
const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
mkdirSync(LITE, { recursive: true });

for (const file of readdirSync(FULL).filter((f) => f.endsWith('.glb'))) {
  const id = file.replace('.glb', '');
  const plan = PLAN[id];
  if (!plan || (only && only !== id)) continue;
  const doc = await io.read(join(FULL, file));
  for (const texture of doc.getRoot().listTextures()) {
    const [w, h] = texture.getSize();
    if (Math.max(w, h) <= plan.texture) continue;
    const normal = /nor_gl/.test(texture.getName());
    const image = await sharp(texture.getImage())
      .resize(plan.texture, plan.texture, { fit: 'inside', kernel: 'lanczos3' })
      .webp({ quality: normal ? 92 : 88, alphaQuality: 100, effort: 6, smartSubsample: true })
      .toBuffer();
    texture.setImage(new Uint8Array(image));
  }
  if (plan.triangles < 1) {
    await doc.transform(weld());
    for (const primitive of doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives())) {
      if (/leaves/.test(primitive.getMaterial()?.getName() ?? '')) continue;
      simplifyPrimitive(primitive, { simplifier: MeshoptSimplifier, ratio: plan.triangles, error: 0.001 });
    }
    await doc.transform(prune());
  }
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'high' }));
  const out = join(LITE, file);
  await io.write(out, doc);
  const [before, after] = [statSync(join(FULL, file)).size, statSync(out).size];
  const kept = after <= before * 0.85;
  if (!kept) rmSync(out);
  console.log(`${id}: ${Math.round(before / 1024)} KB -> ${Math.round(after / 1024)} KB${kept ? '' : ' (not worth it: left out)'}`);
}
