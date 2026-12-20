import {
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  type IUniform,
  MathUtils,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  SRGBColorSpace,
  Vector3,
} from 'three';

/**
 * Sakura blossom grown procedurally on a tree model: the model's leaf cards are
 * taken away, and where they were, thousands of small cards are scattered, each
 * carrying a cluster of five-petal flowers drawn on a canvas.
 *
 * To look grown rather than copy-pasted: four different cluster drawings; cards
 * gather in clumps with gaps between; sizes vary a lot; whole branches lean whiter
 * or pinker; each card sways a little in the wind, outer ones most. Each card's
 * normal points out from the middle of the canopy, so the blossom shades like a
 * soft cloud, and sunlight through the petals adds a faint glow.
 */

let texture: CanvasTexture | null = null;

/** Four flower clusters in a 2×2 atlas, drawn once and shared. */
function flowerAtlas(): CanvasTexture {
  if (texture) return texture;
  const cell = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = cell * 2;
  const ctx = canvas.getContext('2d')!;
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  const flower = (x: number, y: number, r: number, turn: number, tilt: number, white: number) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(turn);
    ctx.scale(1, tilt);
    for (let i = 0; i < 5; i++) {
      ctx.save();
      ctx.rotate((i / 5) * Math.PI * 2 + (rand() - 0.5) * 0.15);
      const g = ctx.createLinearGradient(0, 0, 0, -r);
      g.addColorStop(0, white > 0.5 ? '#f6b6c8' : '#ef8fab');
      g.addColorStop(0.4, white > 0.5 ? '#fde6ec' : '#f9cdd9');
      g.addColorStop(1, white > 0.5 ? '#fffafb' : '#fff1f4');
      ctx.fillStyle = g;
      const w = 0.55 + rand() * 0.12;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(-r * w, -r * 0.3, -r * w, -r * 0.95, -r * 0.18, -r);
      ctx.lineTo(0, -r * 0.84);
      ctx.lineTo(r * 0.18, -r);
      ctx.bezierCurveTo(r * w, -r * 0.95, r * w, -r * 0.3, 0, 0);
      ctx.fill();
      ctx.restore();
    }
    for (let i = 0; i < 9; i++) {
      const a = rand() * Math.PI * 2;
      const d = r * (0.18 + rand() * 0.2);
      ctx.fillStyle = rand() < 0.5 ? '#c94f72' : '#f0c66a';
      ctx.beginPath();
      ctx.arc(Math.cos(a) * d, Math.sin(a) * d, r * 0.05, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };

  const bud = (x: number, y: number, r: number) => {
    const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, 0, x, y, r);
    g.addColorStop(0, '#fbd0dc');
    g.addColorStop(1, '#df7396');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y, r * 0.7, r, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  };

  // Variants: a full round cluster, a loose spray, a small tight bunch, a whiter one with buds.
  const variants = [
    { flowers: 10, spread: 0.3, size: 0.19, buds: 2, white: 0.3 },
    { flowers: 8, spread: 0.34, size: 0.17, buds: 4, white: 0.2 },
    { flowers: 6, spread: 0.24, size: 0.21, buds: 1, white: 0.6 },
    { flowers: 9, spread: 0.32, size: 0.18, buds: 5, white: 0.9 },
  ];
  variants.forEach((v, n) => {
    const ox = (n % 2) * cell;
    const oy = Math.floor(n / 2) * cell;
    ctx.save();
    ctx.beginPath();
    ctx.rect(ox, oy, cell, cell);
    ctx.clip();
    for (let i = 0; i < v.buds; i++) bud(ox + cell * (0.18 + rand() * 0.64), oy + cell * (0.15 + rand() * 0.7), cell * 0.033);
    const placed: [number, number, number][] = [];
    for (let tries = 0; placed.length < v.flowers && tries < 400; tries++) {
      const a = rand() * Math.PI * 2;
      const d = Math.sqrt(rand()) * cell * v.spread;
      const x = cell / 2 + Math.cos(a) * d;
      const y = cell / 2 + Math.sin(a) * d;
      const r = cell * (v.size - (d / cell) * 0.1) * (0.8 + rand() * 0.4);
      if (x - r < 2 || y - r < 2 || x + r > cell - 2 || y + r > cell - 2) continue;
      if (placed.some(([px, py, pr]) => Math.hypot(px - x, py - y) < (pr + r) * 0.55)) continue;
      placed.push([x, y, r]);
    }
    placed.sort((a, b) => a[2] - b[2]).forEach(([x, y, r]) =>
      flower(ox + x, oy + y, r, rand() * Math.PI * 2, 0.65 + rand() * 0.35, rand() < v.white ? 1 : 0));
    ctx.restore();
  });

  texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export interface BlossomOptions {
  /** How many flower cards. */
  count: number;
  /** Typical card size in metres, in the tree's own units. */
  size: number;
  /** How far cards scatter round the old leaf positions, in metres. */
  spread: number;
  seed: number;
  /** 0 (night) to 1 (day): how much sunlight glows through the petals. */
  sunlight: IUniform<number>;
  /** Direction towards the sun, in world space. */
  sunDirection: Vector3;
  /** Seconds, for the sway. */
  time: IUniform<number>;
  /** Smooth card edges with alpha-to-coverage (needs a multisampled target). */
  antialias: boolean;
}

/** Smooth 3D value noise in 0..1, for clumping and colour drift. */
function noise3(x: number, y: number, z: number): number {
  const h = (i: number, j: number, k: number) => {
    const s = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const f = (t: number) => t * t * (3 - 2 * t);
  const u = f(x - xi), v = f(y - yi), w = f(z - zi);
  const l = MathUtils.lerp;
  return l(
    l(l(h(xi, yi, zi), h(xi + 1, yi, zi), u), l(h(xi, yi + 1, zi), h(xi + 1, yi + 1, zi), u), v),
    l(l(h(xi, yi, zi + 1), h(xi + 1, yi, zi + 1), u), l(h(xi, yi + 1, zi + 1), h(xi + 1, yi + 1, zi + 1), u), v),
    w,
  );
}

/**
 * Replaces the leaves of `tree` with blossom. Returns the blossom material so the
 * caller can add its own lighting patches (they chain onto this one).
 */
export function addBlossom(tree: Object3D, options: BlossomOptions): MeshStandardMaterial {
  tree.updateMatrixWorld(true);
  const toRoot = new Matrix4().copy(tree.matrixWorld).invert();
  const anchors: Vector3[] = [];
  const leaves: Mesh[] = [];
  tree.traverse((o) => {
    const mesh = o as Mesh;
    const material = mesh.material as MeshStandardMaterial | undefined;
    if (!mesh.isMesh || !material || !(material.alphaTest > 0)) return;
    leaves.push(mesh);
    const m = new Matrix4().multiplyMatrices(toRoot, mesh.matrixWorld);
    const p = mesh.geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++) anchors.push(new Vector3().fromBufferAttribute(p, i).applyMatrix4(m));
  });
  leaves.forEach((l) => l.removeFromParent());

  const centre = new Vector3();
  anchors.forEach((a) => centre.add(a));
  centre.divideScalar(Math.max(1, anchors.length));
  // The canopy's middle sits lower than the average leaf; lower it a little so normals spread out.
  centre.y *= 0.85;
  let reach = 0;
  anchors.forEach((a) => (reach = Math.max(reach, a.distanceTo(centre))));

  let seed = options.seed;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const { count, size, spread } = options;
  const positions = new Float32Array(count * 4 * 3);
  const normals = new Float32Array(count * 4 * 3);
  const uvs = new Float32Array(count * 4 * 2);
  const colours = new Float32Array(count * 4 * 3);
  const cards = new Float32Array(count * 4);
  const sway = new Float32Array(count * 4);
  const index: number[] = [];
  const out = new Vector3();
  const facing = new Vector3();
  const u = new Vector3();
  const v = new Vector3();
  const corner = new Vector3();
  const normal = new Vector3();
  const tint = new Color();
  const whiter = new Color(1.0, 0.985, 0.99);
  const pinker = new Color(1.0, 0.82, 0.88);
  const clump = 1.1 / Math.max(size * 4, 0.01);

  for (let i = 0; i < count; i++) {
    // Clumps and gaps: anchors in "thin" patches of noise are mostly passed over.
    let a = centre;
    for (let tries = 0; tries < 6; tries++) {
      const c = anchors[Math.floor(rand() * anchors.length)] ?? centre;
      const keep = MathUtils.smoothstep(noise3(c.x * clump, c.y * clump, c.z * clump), 0.25, 0.7);
      a = c;
      if (rand() < 0.4 + 0.6 * keep) break;
    }
    const p = new Vector3(a.x + (rand() - 0.5) * spread * 2, a.y + (rand() - 0.5) * spread * 1.4, a.z + (rand() - 0.5) * spread * 2);
    out.copy(p).sub(centre).normalize();
    facing.set(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize().multiplyScalar(0.9).add(out).normalize();
    u.set(0, 1, 0).cross(facing);
    if (u.lengthSq() < 1e-4) u.set(1, 0, 0);
    u.normalize();
    v.crossVectors(facing, u).normalize();
    const turn = rand() * Math.PI * 2;
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    // Sizes vary a lot, with most small and a few big: like real clusters.
    const s2 = size * (0.65 + Math.pow(rand(), 2.2) * 1.1) * 0.5;
    normal.copy(out).multiplyScalar(0.75).addScaledVector(facing, 0.25).add(new Vector3(0, 0.25, 0)).normalize();

    const k = rand();
    const depth = MathUtils.smoothstep(p.distanceTo(centre) / Math.max(reach, 0.001), 0.25, 0.95);
    const under = MathUtils.clamp(0.5 + out.y * 0.5, 0, 1);
    const shade = (0.42 + 0.58 * depth) * (0.7 + 0.3 * under) * (0.9 + k * 0.16);
    // Whole branches drift whiter or pinker.
    tint.copy(whiter).lerp(pinker, MathUtils.smoothstep(noise3(p.x * 0.45 + 9, p.y * 0.45, p.z * 0.45), 0.3, 0.75));
    const variant = Math.floor(rand() * 4);
    const ox = (variant % 2) * 0.5;
    const oy = Math.floor(variant / 2) * 0.5;
    const card = rand();
    const swing = (0.3 + 0.7 * depth) * s2;
    for (let j = 0; j < 4; j++) {
      const x = j === 0 || j === 3 ? -1 : 1;
      const y = j < 2 ? -1 : 1;
      corner.copy(p).addScaledVector(u, (x * c - y * s) * s2).addScaledVector(v, (x * s + y * c) * s2);
      positions.set([corner.x, corner.y, corner.z], (i * 4 + j) * 3);
      normals.set([normal.x, normal.y, normal.z], (i * 4 + j) * 3);
      uvs.set([ox + ((x + 1) / 2) * 0.5, oy + ((y + 1) / 2) * 0.5], (i * 4 + j) * 2);
      colours.set([shade * tint.r, shade * tint.g, shade * tint.b], (i * 4 + j) * 3);
      cards[i * 4 + j] = card;
      sway[i * 4 + j] = swing;
    }
    index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new Float32BufferAttribute(colours, 3));
  // A random number per card: lets a tree show fewer flowers (buds, or petals falling).
  geometry.setAttribute('aCard', new Float32BufferAttribute(cards, 1));
  // How far each card swings in the wind: outer cards and bigger clusters most.
  geometry.setAttribute('aSway', new Float32BufferAttribute(sway, 1));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();

  const material = new MeshStandardMaterial({
    map: flowerAtlas(),
    vertexColors: true,
    alphaTest: 0.42,
    // With MSAA, cut-out edges become soft coverage instead of jagged pixels.
    alphaToCoverage: options.antialias,
    side: DoubleSide,
    roughness: 0.55,
    metalness: 0,
  });
  material.userData.world = true;
  const sunDirection = { value: options.sunDirection.clone().normalize() };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSunlight = options.sunlight;
    shader.uniforms.uSunDirection = sunDirection;
    shader.uniforms.uSwayTime = options.time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uSwayTime;\nattribute float aSway;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      {
        // A slow sway of the whole branch plus a quicker flutter of each cluster.
        vec2 base = vec2(0.0);
        #ifdef USE_INSTANCING
          base = instanceMatrix[3].xz;
        #endif
        float slow = sin(uSwayTime * 0.7 + dot(position.xz, vec2(0.21, 0.17)) + base.x * 0.3);
        float quick = sin(uSwayTime * 2.3 + dot(position, vec3(1.7, 1.1, 1.3)) + base.y);
        transformed += vec3(0.9, 0.15, 0.45) * (slow * 0.12 + quick * 0.05) * aSway;
      }`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uSunlight;\nuniform vec3 uSunDirection;')
      // The soft normals already point outwards on both sides of a card.
      .replace('float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;', 'float faceDirection = 1.0;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      {
        // Sunlight through the petals when looking towards the sun.
        vec3 sunView = normalize((viewMatrix * vec4(uSunDirection, 0.0)).xyz);
        float through = pow(max(dot(normalize(-vViewPosition), sunView), 0.0), 3.0);
        totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.82, 0.78) * uSunlight * (0.04 + through * 0.3);
        // By night the blossom keeps a faint pale glow, as under moonlight.
        totalEmissiveRadiance += diffuseColor.rgb * vec3(0.55, 0.5, 0.6) * (1.0 - uSunlight) * 0.09;
      }`);
  };
  material.customProgramCacheKey = () => `world-blossom${options.antialias ? '-a2c' : ''}`;

  const mesh = new Mesh(geometry, material);
  mesh.name = 'blossom';
  // Positions are in the tree's own space: undo the root's transform as a child.
  mesh.matrixAutoUpdate = false;
  mesh.matrix.identity();
  tree.add(mesh);
  return material;
}
