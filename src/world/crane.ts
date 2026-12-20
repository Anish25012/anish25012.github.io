import {
  AlwaysDepth,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  Group,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  SRGBColorSpace,
} from 'three';

/**
 * Stealth's removal letter, which folds itself into a paper crane (the Stealth → Aurora
 * transition). One low-poly origami crane whose triangles start out tiling the flat
 * letter: the letter's ink stays on the paper as it folds, as it would on real origami.
 *
 * Crane space: forward +x, up +y, wings along ±z. The flat letter lies in the y/z plane
 * facing +x, so a crane turned to face the camera shows the letter face on.
 */
export interface PaperCrane {
  readonly group: Group;
  /** fold: 0 = the flat letter, 1 = the crane. seconds: scene time, for the wingbeat. */
  pose(fold: number, seconds: number): void;
  setOpacity(amount: number): void;
  /** 0 = day, 1 = night. */
  setNight(amount: number): void;
  dispose(): void;
}

type V = [number, number, number];

/** The crane's triangles; `wing` marks a tip that follows the wingbeat (±1 = side). */
function craneTriangles(flap: number): V[][] {
  const lift = 0.12 + 0.95 * Math.sin(flap);
  const reach = 0.95 * Math.cos(flap);
  const front: V = [0.2, 0.12, 0];
  const back: V = [-0.2, 0.12, 0];
  const nose: V = [0.3, 0.04, 0];
  const rump: V = [-0.3, 0.04, 0];
  const keelL: V = [0, -0.2, 0.13];
  const keelR: V = [0, -0.2, -0.13];
  return [
    [front, back, [-0.05, lift, reach]],
    [front, [-0.05, lift, -reach], back],
    [nose, rump, keelL],
    [nose, keelR, rump],
    [keelL, keelR, nose],
    [keelR, keelL, rump],
    [[0.18, 0, 0.03], nose, [0.8, 0.62, 0]],
    [nose, [0.18, 0, -0.03], [0.8, 0.62, 0]],
    [[0.76, 0.6, 0.012], [0.82, 0.63, -0.012], [0.95, 0.5, 0]],
    [[-0.18, 0, 0.03], rump, [-0.88, 0.62, 0]],
    [rump, [-0.18, 0, -0.03], [-0.88, 0.62, 0]],
  ];
}

const COUNT = craneTriangles(0).length;
const W = 0.9;
const H = 1.27;

/**
 * The flat letter: a fan of triangles from its centre to eleven points around its edge,
 * the four corners among them, so together they make the whole sheet.
 */
function letterTriangles(): V[][] {
  const w = W / 2;
  const h = H / 2;
  const edge: [number, number][] = [
    [-w, h], [-w / 3, h], [w / 3, h], [w, h], [w, 0],
    [w, -h], [w / 3, -h], [-w / 3, -h], [-w, -h], [-w, -h / 3], [-w, h / 3],
  ];
  // Letter (u right, v up) → crane space: seen from +x, screen right is −z.
  const at = ([u, v]: [number, number]): V => [0, v, -u];
  return edge.map((p, i) => [at([0, 0]), at(p), at(edge[(i + 1) % COUNT])]);
}

/** The letter itself: cream paper, a few lines of brush writing and a vermilion seal. */
function letterTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 360;
  canvas.height = 508;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#f7efe1';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = 'rgba(42, 26, 31, 0.78)';
  ctx.lineCap = 'round';
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(48, 70);
  ctx.lineTo(250, 70);
  ctx.stroke();
  ctx.lineWidth = 3.2;
  for (let line = 0; line < 9; line++) {
    const y = 128 + line * 34;
    const end = line === 8 ? 170 : 290 + rand() * 30;
    ctx.beginPath();
    ctx.moveTo(48, y);
    for (let x = 48; x < end; x += 18) ctx.lineTo(x + 14, y + (rand() - 0.5) * 3);
    ctx.stroke();
  }
  ctx.fillStyle = '#b3321f';
  ctx.globalAlpha = 0.9;
  ctx.fillRect(244, 418, 62, 62);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = '#f7efe1';
  ctx.lineWidth = 3;
  ctx.strokeRect(252, 426, 46, 46);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

const smoother = (x: number) => x * x * x * (x * (x * 6 - 15) + 10);

export function createPaperCrane(): PaperCrane {
  const flat = letterTriangles();
  const positions = new Float32Array(COUNT * 9);
  const uvs = new Float32Array(COUNT * 6);
  flat.forEach((tri, i) => tri.forEach(([, v, z], j) => {
    uvs[i * 6 + j * 2] = -z / W + 0.5;
    uvs[i * 6 + j * 2 + 1] = v / H + 0.5;
  }));
  const geometry = new BufferGeometry();
  const position = new BufferAttribute(positions, 3);
  position.setUsage(35048); // DynamicDrawUsage
  geometry.setAttribute('position', position);
  geometry.setAttribute('uv', new BufferAttribute(uvs, 2));

  const map = letterTexture();
  const material = new MeshStandardMaterial({
    // Warm washi, so it stands out from the pale pink haze by day.
    color: new Color(1, 0.9, 0.76),
    map,
    emissiveMap: map,
    emissive: new Color(0, 0, 0),
    roughness: 0.92,
    metalness: 0,
    flatShading: true,
    side: DoubleSide,
    transparent: true,
    // It flies just ahead of the camera: drawn over the branches it passes, while still
    // writing its depth, so the haze treats it as near (with no depth test at all,
    // nothing is written and it would be fogged like the far end of the grove).
    depthFunc: AlwaysDepth,
  });
  const mesh = new Mesh(geometry, material);
  mesh.renderOrder = 10;
  mesh.frustumCulled = false;
  // The group's +z is the crane's forward: group.lookAt(camera) shows the letter face on.
  mesh.rotation.y = -Math.PI / 2;
  const group = new Group();
  group.add(mesh);
  group.visible = false;

  return {
    group,
    pose(fold, seconds) {
      const f = MathUtils.clamp(fold, 0, 1);
      // The wings beat once folded, starting from spread flat.
      const beat = smoother(MathUtils.clamp((f - 0.7) / 0.3, 0, 1));
      const flap = beat * (0.25 + 0.55 * Math.sin(seconds * 8.5));
      const crane = craneTriangles(flap);
      for (let i = 0; i < COUNT; i++) {
        // Each piece folds in its turn, lifting out of the sheet on the way.
        const m = smoother(MathUtils.clamp((f - (i / COUNT) * 0.35) / 0.65, 0, 1));
        const bulge = Math.sin(Math.PI * m) * 0.22 * (i % 2 ? 1 : -1);
        for (let j = 0; j < 3; j++) {
          const a = flat[i][j];
          const b = crane[i][j];
          const o = i * 9 + j * 3;
          positions[o] = a[0] + (b[0] - a[0]) * m + bulge;
          positions[o + 1] = a[1] + (b[1] - a[1]) * m;
          positions[o + 2] = a[2] + (b[2] - a[2]) * m;
        }
      }
      position.needsUpdate = true;
    },
    setOpacity(amount) {
      material.opacity = MathUtils.clamp(amount, 0, 1);
      group.visible = material.opacity > 0.001;
    },
    setNight(amount) {
      // A little warm light of its own by day; lantern-lit paper at night, so it still
      // reads against the dark grove.
      material.emissive.setRGB(0.55, 0.42, 0.3).multiplyScalar(MathUtils.lerp(0.12, 1, MathUtils.clamp(amount, 0, 1)));
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      map.dispose();
    },
  };
}
