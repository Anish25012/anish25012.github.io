import {
  Color,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  RepeatWrapping,
  SRGBColorSpace,
  type Texture,
} from 'three';

/** Smooth value noise, seeded, for terrain heights. */
function makeNoise(seed: number) {
  const hash = (x: number, y: number) => {
    let h = (x * 374761393 + y * 668265263 + seed * 982451653) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const noise = (x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = smooth(x - xi), yf = smooth(y - yi);
    const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
    return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
  };
  return (x: number, y: number, octaves = 5) => {
    let sum = 0, amp = 0.5, freq = 1;
    for (let i = 0; i < octaves; i++) {
      sum += amp * noise(x * freq, y * freq);
      amp *= 0.5;
      freq *= 2.03;
    }
    return sum;
  };
}

export interface GroundTextures {
  diff: Texture;
  normal: Texture;
  arm: Texture;
}

function groundMaterial(t: GroundTextures, repeat: number, tint: Color): MeshStandardMaterial {
  for (const tex of [t.diff, t.normal, t.arm]) {
    tex.wrapS = tex.wrapT = RepeatWrapping;
    tex.repeat.set(repeat, repeat);
    tex.anisotropy = 8;
  }
  t.diff.colorSpace = SRGBColorSpace;
  return new MeshStandardMaterial({
    map: t.diff,
    normalMap: t.normal,
    roughnessMap: t.arm,
    aoMap: t.arm,
    color: tint,
    roughness: 1,
    metalness: 0,
  });
}

interface RidgeSpec {
  /** Centre and size of the ridge's footprint, in metres. */
  x: number; z: number; width: number; depth: number;
  height: number;
  /** Where along x (0..1) the ridge is highest; it falls away to either side. */
  peak: number;
  seed: number;
  segments: number;
}

/**
 * A mountain ridge: a heightfield that rises from the lake's far shore and falls
 * away at its ends, with ridged noise for crags. Far ridges are mostly seen through fog.
 */
function ridge(spec: RidgeSpec, material: MeshStandardMaterial): Mesh {
  const geo = new PlaneGeometry(spec.width, spec.depth, spec.segments, Math.round(spec.segments * spec.depth / spec.width));
  geo.rotateX(-Math.PI / 2);
  const noise = makeNoise(spec.seed);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const lx = pos.getX(i), lz = pos.getZ(i);
    const u = lx / spec.width + 0.5;          // 0..1 along the ridge
    const v = 0.5 - lz / spec.depth;          // 0 at the water, 1 at the back
    const along = Math.exp(-((u - spec.peak) ** 2) / 0.09);
    const rise = Math.sin(Math.min(1, v * 1.4) * Math.PI * 0.5);
    const crag = 1 - Math.abs(noise(lx * 0.006, lz * 0.006, 6) * 2 - 1);
    const h = spec.height * along * rise * (0.55 + 0.75 * crag * crag) - 6 * (1 - rise);
    pos.setY(i, h);
  }
  geo.computeVertexNormals();
  geo.setAttribute('uv1', geo.attributes.uv);
  const mesh = new Mesh(geo, material);
  mesh.position.set(spec.x, 0, spec.z);
  mesh.receiveShadow = false;
  return mesh;
}

/** The near shore under the cherry tree and jetty: low ground rising gently from the water. */
function shore(material: MeshStandardMaterial): Mesh {
  const geo = new PlaneGeometry(90, 110, 120, 140);
  geo.rotateX(-Math.PI / 2);
  const noise = makeNoise(11);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    // The waterline wanders along local x ≈ 28 (world x ≈ -12); land rises towards -x.
    const edge = 28 + 7 * Math.sin(z * 0.035) + 5 * noise(z * 0.05, 3);
    const h = (edge - x) * 0.11 + 1.4 * noise(x * 0.06, z * 0.06, 4) - 0.7;
    pos.setY(i, Math.max(-1.5, Math.min(h, 7)));
  }
  geo.computeVertexNormals();
  geo.setAttribute('uv1', geo.attributes.uv);
  const mesh = new Mesh(geo, material);
  mesh.position.set(-40, 0, -30);
  mesh.receiveShadow = true;
  return mesh;
}

export interface Terrain {
  group: Group;
  materials: MeshStandardMaterial[];
}

export function createTerrain(rock: GroundTextures, grass: GroundTextures): Terrain {
  const rockMat = groundMaterial(rock, 60, new Color(0.62, 0.5, 0.52));
  const farRockMat = rockMat.clone();
  farRockMat.color = new Color(0.5, 0.42, 0.48);
  const grassMat = groundMaterial(grass, 14, new Color(0.78, 0.7, 0.62));

  const group = new Group();
  group.name = 'terrain';
  // Left and right mountains frame a low gap straight ahead, where the sun sits.
  group.add(ridge({ x: -330, z: -620, width: 620, depth: 360, height: 210, peak: 0.42, seed: 3, segments: 220 }, rockMat));
  group.add(ridge({ x: 340, z: -560, width: 600, depth: 380, height: 260, peak: 0.6, seed: 5, segments: 220 }, rockMat));
  group.add(ridge({ x: 0, z: -1300, width: 1600, depth: 500, height: 70, peak: 0.5, seed: 9, segments: 200 }, farRockMat));
  group.add(ridge({ x: -150, z: -260, width: 260, depth: 160, height: 55, peak: 0.3, seed: 13, segments: 140 }, rockMat));
  group.add(shore(grassMat));
  return { group, materials: [rockMat, farRockMat, grassMat] };
}
