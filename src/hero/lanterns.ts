import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Object3D,
  PointLight,
  Quaternion,
  Vector3,
  type Ray,
} from 'three';

/**
 * Floating paper lanterns on the lake. The paper's glow and every point light
 * are night-only (see lighting.ts), so each lantern lights up as the seam
 * passes over it: sweeping the seam lights them one by one.
 */
export interface FloatingLanterns {
  group: Group;
  /** Paper and wood: pass both through applyDayNight (paper with emissiveNight). */
  paper: MeshStandardMaterial;
  wood: MeshStandardMaterial;
  /** Bob and drift on the water. Pass frozen scene time for reduced motion. */
  update(seconds: number): void;
  /** Easter egg: index of the lantern the ray hits, or -1. */
  pick(ray: Ray): number;
  /** Easter egg: let lantern `index` rise up into the sky. `seconds` is scene time. */
  release(index: number, seconds: number): void;
  dispose(): void;
}

interface Float {
  home: Vector3;
  phase: number;
  spin: number;
  flight?: { start: number; height: number; origin: Vector3 };
}

/** Seeded so the layout is the same on every visit. */
function random(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface FloatingLanternOptions {
  count: number;
  /** Where on the lake they float: a band ahead of the camera, in world metres. */
  xRange: [number, number];
  zRange: [number, number];
  seed?: number;
}

export function createFloatingLanterns(options: FloatingLanternOptions): FloatingLanterns {
  const { count, xRange, zRange, seed = 7 } = options;
  const rand = random(seed);

  // A square paper shade on a small wooden raft, like a toro nagashi lantern.
  const shade = new CylinderGeometry(0.17, 0.2, 0.34, 4, 1, true);
  shade.rotateY(Math.PI / 4);
  shade.translate(0, 0.25, 0);
  const raft = new BoxGeometry(0.42, 0.07, 0.42);
  raft.translate(0, 0.035, 0);

  const paper = new MeshStandardMaterial({
    color: new Color(0.95, 0.82, 0.66),
    emissive: new Color(1.0, 0.52, 0.2),
    emissiveIntensity: 7,
    roughness: 0.85,
    side: DoubleSide,
  });
  const wood = new MeshStandardMaterial({ color: new Color(0.24, 0.14, 0.1), roughness: 0.8 });

  const shades = new InstancedMesh(shade, paper, count);
  const rafts = new InstancedMesh(raft, wood, count);
  shades.name = 'lantern-paper';
  rafts.name = 'lantern-rafts';

  // Lanterns thin out with distance, as if they drifted out from the jetty.
  const floats: Float[] = [];
  for (let i = 0; i < count; i++) {
    const t = rand();
    const z = zRange[1] + (zRange[0] - zRange[1]) * t * t;
    const spread = 0.35 + 0.65 * t;
    const mid = (xRange[0] + xRange[1]) / 2;
    const x = mid + (rand() - 0.5) * (xRange[1] - xRange[0]) * spread;
    floats.push({ home: new Vector3(x, 0, z), phase: rand() * Math.PI * 2, spin: rand() * Math.PI * 2 });
  }

  const m = new Matrix4();
  const q = new Quaternion();
  const p = new Vector3();
  const s = new Vector3(1, 1, 1);
  const axis = new Vector3();
  const up = new Vector3(0, 1, 0);
  const rock = new Quaternion();
  const motion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  // Scene time stops with reduced motion. Keep only the requested flights ticking.
  let extraSeconds = 0;
  let lastFrame = performance.now();

  function update(seconds: number) {
    const now = performance.now();
    if (motion?.matches) extraSeconds += (now - lastFrame) / 1000;
    lastFrame = now;
    for (let i = 0; i < floats.length; i++) {
      const f = floats[i];
      const a = seconds * 0.6 + f.phase;
      p.set(
        f.home.x + Math.sin(seconds * 0.05 + f.phase) * 0.6,
        Math.sin(a) * 0.025 - 0.01,
        f.home.z + Math.cos(seconds * 0.04 + f.phase) * 0.4,
      );
      // A slow turn plus a slight rock on the ripples.
      q.setFromAxisAngle(up, f.spin + seconds * 0.03);
      axis.set(Math.cos(a), 0, Math.sin(a));
      q.multiply(rock.setFromAxisAngle(axis, Math.sin(a * 1.3) * 0.05));
      m.compose(p, q, s);
      rafts.setMatrixAt(i, m);
      if (f.flight) {
        const age = seconds + extraSeconds - f.flight.start;
        if (age >= 60) {
          f.flight = undefined;
        } else if (age >= 59) {
          // Bring the paper back gently, growing from the raft.
          m.scale(s.setScalar(Math.max(0.001, age - 59)));
          s.setScalar(1);
        } else {
          p.copy(f.flight.origin);
          p.y += f.flight.height * Math.min(1, age / 12);
          if (!motion?.matches) p.x += 0.45 * Math.sin(age * 1.1) * Math.min(1, age);
          m.setPosition(p);
        }
      }
      shades.setMatrixAt(i, m);
    }
    shades.instanceMatrix.needsUpdate = true;
    rafts.instanceMatrix.needsUpdate = true;
  }
  update(0);

  const group = new Group();
  group.name = 'floating-lanterns';
  group.add(shades, rafts);
  return {
    group,
    paper,
    wood,
    update,
    pick(ray) {
      let best = -1;
      let closest = Infinity;
      for (let i = 0; i < floats.length; i++) {
        if (floats[i].flight) continue;
        shades.getMatrixAt(i, m);
        p.set(0, 0.25, 0).applyMatrix4(m).applyMatrix4(shades.matrixWorld);
        const distance = p.distanceTo(ray.origin);
        const miss = ray.distanceSqToPoint(p);
        // Prefer the closest on screen when several tap targets overlap.
        const angularMiss = miss / (distance * distance);
        if (miss <= Math.max(0.35, distance * 0.012) ** 2 && angularMiss < closest) {
          best = i;
          closest = angularMiss;
        }
      }
      return best;
    },
    release(index, seconds) {
      const f = floats[index];
      if (!f || f.flight) return;
      // Clear the top of the lake camera's wider portrait view too.
      rafts.getMatrixAt(index, m);
      const origin = new Vector3().setFromMatrixPosition(m);
      const depth = 20 - origin.z;
      const portrait = typeof window !== 'undefined' && window.innerWidth < window.innerHeight;
      f.flight = { start: seconds + extraSeconds, origin, height: 3.5 + depth * (portrait ? 0.58 : 0.4) };
    },
    dispose() {
      shade.dispose();
      raft.dispose();
      paper.dispose();
      wood.dispose();
      shades.dispose();
      rafts.dispose();
    },
  };
}

/**
 * A warm point light for a lantern that stands on the shore or jetty.
 * Point lights only shine on the night side, so they need no switching.
 */
export function lanternLight(position: Vector3, intensity = 6, distance = 14): PointLight {
  const light = new PointLight(new Color(1.0, 0.6, 0.3), intensity, distance, 2);
  light.position.copy(position);
  light.name = 'lantern-light';
  return light;
}

/** A slow, gentle flicker, the same for every visit. Seconds in, multiplier out. */
export function flicker(seconds: number, phase: number): number {
  return 0.9 + 0.06 * Math.sin(seconds * 7.3 + phase) + 0.04 * Math.sin(seconds * 13.1 + phase * 2.1);
}

/** Make the glass of the wooden lantern model glow at night. */
export function makeGlassGlow(root: Object3D): MeshStandardMaterial[] {
  const glowing: MeshStandardMaterial[] = [];
  root.traverse((o) => {
    const mesh = o as { isMesh?: boolean; material?: MeshStandardMaterial };
    if (!mesh.isMesh || !mesh.material || !/glass/i.test(mesh.material.name)) return;
    const mat = mesh.material;
    mat.emissive = new Color(1.0, 0.55, 0.22);
    mat.emissiveIntensity = 9;
    glowing.push(mat);
  });
  return glowing;
}
