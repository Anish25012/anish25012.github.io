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
 * carrying a cluster of five-petal flowers drawn on a canvas. Each card gets a
 * normal that points out from the middle of the canopy, so the blossom shades
 * like a soft cloud, and sunlight through the petals adds a faint glow.
 */

let texture: CanvasTexture | null = null;

/** A cluster of sakura flowers and a few buds, drawn once and shared. */
function flowerTexture(): CanvasTexture {
  if (texture) return texture;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  const flower = (x: number, y: number, r: number, turn: number, tilt: number) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(turn);
    ctx.scale(1, tilt);
    for (let i = 0; i < 5; i++) {
      ctx.save();
      ctx.rotate((i / 5) * Math.PI * 2);
      // A petal: rounded, wider towards its tip, with the sakura notch at the end.
      const g = ctx.createLinearGradient(0, 0, 0, -r);
      g.addColorStop(0, '#f39bb4');
      g.addColorStop(0.35, '#fcd5df');
      g.addColorStop(1, '#fff6f8');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(-r * 0.62, -r * 0.3, -r * 0.62, -r * 0.95, -r * 0.18, -r);
      ctx.lineTo(0, -r * 0.84);
      ctx.lineTo(r * 0.18, -r);
      ctx.bezierCurveTo(r * 0.62, -r * 0.95, r * 0.62, -r * 0.3, 0, 0);
      ctx.fill();
      ctx.restore();
    }
    // Stamens.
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
    g.addColorStop(1, '#e07898');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y, r * 0.7, r, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  };

  // A loose, round cluster: big flowers in the middle, smaller ones and buds round the edge.
  for (let i = 0; i < 3; i++) bud(size * (0.2 + rand() * 0.6), size * (0.15 + rand() * 0.7), size * 0.035);
  const placed: [number, number, number][] = [];
  for (let tries = 0; placed.length < 9 && tries < 400; tries++) {
    const a = rand() * Math.PI * 2;
    const d = Math.sqrt(rand()) * size * 0.32;
    const x = size / 2 + Math.cos(a) * d;
    const y = size / 2 + Math.sin(a) * d;
    const r = size * (0.15 - (d / size) * 0.12) * (0.85 + rand() * 0.3);
    if (placed.some(([px, py, pr]) => Math.hypot(px - x, py - y) < (pr + r) * 0.62)) continue;
    placed.push([x, y, r]);
  }
  placed.sort((a, b) => a[2] - b[2]).forEach(([x, y, r]) => flower(x, y, r, rand() * Math.PI * 2, 0.7 + rand() * 0.3));

  texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export interface BlossomOptions {
  /** How many flower cards. */
  count: number;
  /** Card size in metres, in the tree's own units. */
  size: number;
  /** How far cards scatter round the old leaf positions, in metres. */
  spread: number;
  seed: number;
  /** 0 (night) to 1 (day): how much sunlight glows through the petals. */
  sunlight: IUniform<number>;
  /** Direction towards the sun, in world space. */
  sunDirection: Vector3;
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
  const index: number[] = [];
  const out = new Vector3();
  const facing = new Vector3();
  const u = new Vector3();
  const v = new Vector3();
  const corner = new Vector3();
  const normal = new Vector3();
  const pale = new Color();

  for (let i = 0; i < count; i++) {
    const a = anchors[Math.floor(rand() * anchors.length)] ?? centre;
    const p = new Vector3(a.x + (rand() - 0.5) * spread * 2, a.y + (rand() - 0.5) * spread * 1.4, a.z + (rand() - 0.5) * spread * 2);
    out.copy(p).sub(centre).normalize();
    // Cards face roughly outwards (so the canopy is full from every side), loosely.
    facing.set(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize().multiplyScalar(0.9).add(out).normalize();
    u.set(0, 1, 0).cross(facing);
    if (u.lengthSq() < 1e-4) u.set(1, 0, 0);
    u.normalize();
    v.crossVectors(facing, u).normalize();
    const turn = rand() * Math.PI * 2;
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    const s2 = size * (0.7 + rand() * 0.6) * 0.5;
    // Soft cloud shading: mostly the outward direction, a little of the card's own facing.
    normal.copy(out).multiplyScalar(0.75).addScaledVector(facing, 0.25).add(new Vector3(0, 0.25, 0)).normalize();
    // A few cards a touch whiter or pinker than the rest.
    const k = rand();
    cards.fill(rand(), i * 4, i * 4 + 4);
    // Shade like a canopy: darker deep inside and underneath, bright on the outer shell.
    const depth = MathUtils.smoothstep(p.distanceTo(centre) / Math.max(reach, 0.001), 0.25, 0.95);
    const under = MathUtils.clamp(0.5 + out.y * 0.5, 0, 1);
    const shade = (0.42 + 0.58 * depth) * (0.7 + 0.3 * under) * (0.88 + k * 0.2);
    pale.setRGB(shade, shade * 0.9, shade * 0.93);
    for (let j = 0; j < 4; j++) {
      const x = j === 0 || j === 3 ? -1 : 1;
      const y = j < 2 ? -1 : 1;
      corner.copy(p).addScaledVector(u, (x * c - y * s) * s2).addScaledVector(v, (x * s + y * c) * s2);
      positions.set([corner.x, corner.y, corner.z], (i * 4 + j) * 3);
      normals.set([normal.x, normal.y, normal.z], (i * 4 + j) * 3);
      uvs.set([(x + 1) / 2, (y + 1) / 2], (i * 4 + j) * 2);
      colours.set([pale.r, pale.g, pale.b], (i * 4 + j) * 3);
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
  geometry.setIndex(index);
  geometry.computeBoundingSphere();

  const material = new MeshStandardMaterial({
    map: flowerTexture(),
    vertexColors: true,
    alphaTest: 0.42,
    side: DoubleSide,
    roughness: 0.55,
    metalness: 0,
  });
  material.userData.world = true;
  const sunDirection = { value: options.sunDirection.clone().normalize() };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSunlight = options.sunlight;
    shader.uniforms.uSunDirection = sunDirection;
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
  material.customProgramCacheKey = () => 'world-blossom';

  const mesh = new Mesh(geometry, material);
  mesh.name = 'blossom';
  // Positions are in the tree's own space: undo the root's transform as a child.
  mesh.matrixAutoUpdate = false;
  mesh.matrix.identity();
  tree.add(mesh);
  return material;
}
