// Thins a dense foliage model for the web.
//
// Poly Haven's trees are built for offline rendering: millions of triangles of
// individual leaf and twig cards. From the hero's camera distance most of that detail
// is sub-pixel. This keeps a seeded random fraction of each primitive's separate
// pieces (connected components) and enlarges each kept piece about its own centre, so
// the canopy keeps its outline and fullness with a fraction of the triangles.

import { compactPrimitive } from '@gltf-transform/functions';

/** Deterministic PRNG so rebuilding the assets gives identical files. */
function mulberry32(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let x = Math.imul(seed ^ (seed >>> 15), seed | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/** Labels each vertex with its connected component, using union-find over the triangles. */
function components(indices, vertexCount) {
  const parent = new Int32Array(vertexCount);
  for (let i = 0; i < vertexCount; i++) parent[i] = i;
  const find = (a) => {
    while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; }
    return a;
  };
  for (let i = 0; i < indices.length; i += 3) {
    const a = find(indices[i]), b = find(indices[i + 1]), c = find(indices[i + 2]);
    if (a !== b) parent[b] = a;
    if (a !== c) parent[find(c)] = find(a);
  }
  const label = new Int32Array(vertexCount);
  for (let i = 0; i < vertexCount; i++) label[i] = find(i);
  return label;
}

/**
 * @param {import('@gltf-transform/core').Document} doc
 * @param {Record<string, { keep: number, grow?: number }>} rules  by material name
 * @param {number} seed
 */
export function thinFoliage(doc, rules, seed = 7) {
  const random = mulberry32(seed);
  const report = [];
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const name = prim.getMaterial()?.getName() ?? '';
      const rule = rules[name];
      if (!rule) continue;
      const indexAccessor = prim.getIndices();
      const posAccessor = prim.getAttribute('POSITION');
      const indices = indexAccessor.getArray();
      const pos = posAccessor.getArray();
      const n = posAccessor.getCount();
      const label = components(indices, n);

      // Decide once per component, and find each kept component's centre.
      const keep = new Map();
      const sum = new Map();
      for (let v = 0; v < n; v++) {
        const c = label[v];
        if (!keep.has(c)) keep.set(c, random() < rule.keep);
        if (!keep.get(c)) continue;
        const s = sum.get(c) ?? [0, 0, 0, 0];
        s[0] += pos[v * 3]; s[1] += pos[v * 3 + 1]; s[2] += pos[v * 3 + 2]; s[3]++;
        sum.set(c, s);
      }
      const grow = rule.grow ?? 1;
      if (grow !== 1) {
        for (let v = 0; v < n; v++) {
          const s = sum.get(label[v]);
          if (!s) continue;
          for (let k = 0; k < 3; k++) {
            const centre = s[k] / s[3];
            pos[v * 3 + k] = centre + (pos[v * 3 + k] - centre) * grow;
          }
        }
        posAccessor.setArray(pos);
      }

      const kept = [];
      for (let i = 0; i < indices.length; i += 3) {
        if (keep.get(label[indices[i]])) kept.push(indices[i], indices[i + 1], indices[i + 2]);
      }
      indexAccessor.setArray(new Uint32Array(kept));
      compactPrimitive(prim);
      report.push(`${name}: ${keep.size} pieces, ${indices.length / 3} -> ${kept.length / 3} triangles`);
    }
  }
  return report;
}
