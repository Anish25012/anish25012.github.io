import {
  Box3,
  Color,
  DoubleSide,
  InstancedBufferAttribute,
  InstancedMesh,
  type PerspectiveCamera,
  Ray,
  ShaderMaterial,
  Sphere,
  Vector2,
  Vector3,
} from 'three';
import { addInstances, petalFragmentShader, petalGeometry } from '../hero/petals';
import type { SharedUniforms } from '../hero/types';
import { TEXT_MASK, type TextMaskUniforms } from './glsl';

/** The hero's petal colour, plus a per-petal dissolve over text. */
const fragmentShader = petalFragmentShader
  .replace('vec3 night = day * 0.25', 'vec3 night = day * vec3(0.5, 0.5, 0.62)')
  .replace('void main() {', `${TEXT_MASK}\nvoid main() {\n  if (textCover(gl_FragCoord.xy) > 0.05 + 0.9 * fract(vVariation * 7.31 + vRadius * 0.01)) discard;`);

/**
 * The sakura world's petals. Like the hero's, every petal moves on the GPU from a
 * formula; on top of that:
 * - the volume they wrap inside follows the camera, so there are always petals around it;
 * - the pointer sends a breeze through them (a push away from the pointer's ray);
 * - fast scrolling swirls them round the view, and they settle as the scroll slows;
 * - a storm ("hanami") brings in extra petals and stronger wind for a few seconds;
 * - bursts: clicking a tree shakes loose a cloud of petals from its canopy.
 */
export interface WorldPetals {
  object: InstancedMesh;
  burst: InstancedMesh;
  setCount(n: number): void;
  update(seconds: number, camera: PerspectiveCamera, pointer: Vector2 | null, scrollSpeed: number): void;
  /** Shakes the tree under the pointer, if any. Trees are [base position, canopy radius]. */
  burstAt(camera: PerspectiveCamera, x: number, y: number, trees: Vector3[], seconds: number): boolean;
  storm(seconds: number): void;
  /** 0..1: a pulse that swells every petal for a moment (the Aurora → Java beat). */
  setBeat(amount: number): void;
  dispose(): void;
}

const BOX = new Vector3(56, 16, 60);
const BURSTS = 6;
const PER_BURST = 160;
const STORM_SECONDS = 6;

const vertexShader = /* glsl */ `
uniform float uPetalTime;
uniform vec3 uWind;
uniform vec3 uBoundsMin;
uniform vec3 uBoundsSize;
uniform vec3 uRayOrigin;
uniform vec3 uRayDir;
uniform float uBreeze;
uniform vec3 uSwirlCentre;
uniform vec3 uSwirlAxis;
uniform float uSwirl;
uniform float uStorm;
uniform float uBase;
uniform float uBeat;

attribute float aRadius;
attribute vec3 aStart;
attribute float aPhase;
attribute float aSpeed;
attribute vec3 aTumbleAxis;
attribute float aTumbleSpeed;
attribute float aVariation;
attribute float aGlow;

varying vec3 vNormal;
varying float vRadius;
varying float vVariation;
varying float vGlow;

vec3 rotateAxis(vec3 v, vec3 axis, float c, float s) {
  return v * c + cross(axis, v) * s + axis * dot(axis, v) * (1.0 - c);
}

void main() {
  float t = uPetalTime;
  float flutter = sin(1.8 * t + aPhase);
  vec3 centre = aStart + uWind * aSpeed * t * (1.0 + 2.5 * uStorm);
  centre += vec3(0.25 * sin(0.73 * t + aPhase), 0.045 * flutter, 0.22 * cos(0.51 * t + aPhase));
  centre = uBoundsMin + mod(centre - uBoundsMin, uBoundsSize);

  // Breeze: pushed away from the pointer's ray, most strongly close to it.
  vec3 d = centre - uRayOrigin;
  vec3 off = d - uRayDir * dot(d, uRayDir);
  float r = length(off);
  centre += (off / max(r, 0.001) * 0.9 + vec3(0.0, 0.35, 0.0)) * uBreeze * exp(-r * r / 6.0);

  // Swirl round the view axis; nearer the axis turns further.
  float swirl = (uSwirl + uStorm * 1.4) * (0.6 + 0.4 * sin(aPhase * 3.0));
  vec3 rel = centre - uSwirlCentre;
  float axial = length(rel - uSwirlAxis * dot(rel, uSwirlAxis));
  float a = swirl / (1.0 + axial * 0.12);
  centre = uSwirlCentre + rotateAxis(rel, uSwirlAxis, cos(a), sin(a));

  // Petals beyond the everyday count only appear in a storm.
  float extra = float(gl_InstanceID) >= uBase ? uStorm : 1.0;
  // None right in front of the lens.
  extra *= smoothstep(1.2, 3.0, distance(centre, cameraPosition));

  float angle = aPhase + aTumbleSpeed * t * (1.0 + uStorm) + 0.2 * flutter;
  float c = cos(angle);
  float s = sin(angle);
  // To the beat: every petal swells and lifts for a moment.
  centre.y += 0.06 * uBeat;
  vec3 offset = rotateAxis(position * extra * (1.0 + 0.85 * uBeat), aTumbleAxis, c, s);
  vNormal = rotateAxis(normal, aTumbleAxis, c, s);
  vRadius = aRadius;
  vVariation = aVariation;
  vGlow = aGlow;
  gl_Position = projectionMatrix * viewMatrix * vec4(centre + offset, 1.0);
}
`;

const burstVertexShader = /* glsl */ `
uniform float uPetalTime;
uniform vec3 uBurstOrigin[${BURSTS}];
uniform float uBurstStart[${BURSTS}];
uniform vec3 uWind;

attribute float aRadius;
attribute vec3 aStart;
attribute float aPhase;
attribute float aSpeed;
attribute vec3 aTumbleAxis;
attribute float aTumbleSpeed;
attribute float aVariation;
attribute float aGlow;

varying vec3 vNormal;
varying float vRadius;
varying float vVariation;
varying float vGlow;

vec3 rotateAxis(vec3 v, vec3 axis, float c, float s) {
  return v * c + cross(axis, v) * s + axis * dot(axis, v) * (1.0 - c);
}

void main() {
  int b = gl_InstanceID / ${PER_BURST};
  float t = uPetalTime - uBurstStart[b];
  float life = 7.0;
  float alive = step(0.0, t) * step(t, life);
  // aStart holds a random direction in a unit box; spread out from the canopy, then drift and fall.
  vec3 dir = normalize(aStart - 0.5 + vec3(0.0, 0.15, 0.0));
  vec3 centre = uBurstOrigin[b] + dir * 3.2 * (1.0 - exp(-1.6 * t)) * aSpeed;
  centre += uWind * t * aSpeed + vec3(0.3 * sin(0.9 * t + aPhase), -0.55 * t, 0.3 * cos(0.7 * t + aPhase));
  float fade = alive * (1.0 - smoothstep(life - 1.5, life, t));

  float angle = aPhase + aTumbleSpeed * 1.6 * t;
  float c = cos(angle);
  float s = sin(angle);
  vec3 offset = rotateAxis(position * fade, aTumbleAxis, c, s);
  vNormal = rotateAxis(normal, aTumbleAxis, c, s);
  vRadius = aRadius;
  vVariation = aVariation;
  vGlow = aGlow;
  gl_Position = projectionMatrix * viewMatrix * vec4(centre + offset, 1.0);
}
`;

export function createWorldPetals(options: { uniforms: SharedUniforms; mask: TextMaskUniforms; count: number }): WorldPetals {
  const { count } = options;
  const unitBox = new Box3(new Vector3(0, 0, 0), BOX.clone());
  const geometry = petalGeometry(0.07);
  addInstances(geometry, count, unitBox, 3);
  const colours = {
    uEdge: { value: new Color(0xf7c6d0) },
    uCentre: { value: new Color(0xfff0f3) },
    uDawn: { value: new Color(0xffe8d0) },
    uAmber: { value: new Color(0xffb45c) },
  };
  const time = { value: 0 };
  const wind = { value: new Vector3(0.45, -0.5, 0.25) };
  const uniforms = {
    ...options.uniforms,
    ...options.mask,
    ...colours,
    uPetalTime: time,
    uWind: wind,
    uBoundsMin: { value: new Vector3() },
    uBoundsSize: { value: BOX.clone() },
    uRayOrigin: { value: new Vector3() },
    uRayDir: { value: new Vector3(0, 0, -1) },
    uBreeze: { value: 0 },
    uSwirlCentre: { value: new Vector3() },
    uSwirlAxis: { value: new Vector3(0, 0, -1) },
    uSwirl: { value: 0 },
    uStorm: { value: 0 },
    uBase: { value: count },
    uBeat: { value: 0 },
  };
  const material = new ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    side: DoubleSide,
    toneMapped: false,
    fog: false,
  });
  const object = new InstancedMesh(geometry, material, count);
  object.frustumCulled = false;

  // Bursts: a fixed pool, reused round-robin.
  const burstGeometry = petalGeometry(0.07);
  addInstances(burstGeometry, BURSTS * PER_BURST, new Box3(new Vector3(), new Vector3(1, 1, 1)), 11);
  const origins = Array.from({ length: BURSTS }, () => new Vector3(0, -1000, 0));
  const starts = Array.from({ length: BURSTS }, () => -1000);
  const burstMaterial = new ShaderMaterial({
    uniforms: {
      ...options.uniforms,
      ...options.mask,
      ...colours,
      uPetalTime: time,
      uWind: wind,
      uBurstOrigin: { value: origins },
      uBurstStart: { value: starts },
    },
    vertexShader: burstVertexShader,
    fragmentShader,
    side: DoubleSide,
    toneMapped: false,
    fog: false,
  });
  const burst = new InstancedMesh(burstGeometry, burstMaterial, BURSTS * PER_BURST);
  burst.frustumCulled = false;
  let nextBurst = 0;

  let previous = 0;
  let breeze = 0;
  let swirl = 0;
  let stormStart = -1000;
  const ray = new Ray();
  const forward = new Vector3();

  return {
    object,
    burst,
    setBeat(amount) {
      uniforms.uBeat.value = Math.max(0, Math.min(1, amount));
    },
    setCount(n) {
      uniforms.uBase.value = Math.max(0, Math.min(count, Math.floor(n)));
    },
    update(seconds, camera, pointer, scrollSpeed) {
      const delta = Math.max(0, Math.min(0.1, seconds - previous));
      previous = seconds;
      time.value += delta;

      // The volume follows the camera, a little ahead of it.
      camera.getWorldDirection(forward);
      uniforms.uBoundsMin.value.copy(camera.position).addScaledVector(forward, BOX.z * 0.35)
        .sub(new Vector3(BOX.x / 2, 0, BOX.z / 2)).setY(-0.2);

      // Breeze follows the pointer and dies away when it stops.
      if (pointer) {
        ray.origin.setFromMatrixPosition(camera.matrixWorld);
        ray.direction.set(pointer.x, pointer.y, 0.5).unproject(camera).sub(ray.origin).normalize();
        uniforms.uRayOrigin.value.copy(ray.origin);
        uniforms.uRayDir.value.copy(ray.direction);
      }
      breeze += ((pointer ? 1 : 0) - breeze) * (1 - Math.exp(-delta * 3));
      uniforms.uBreeze.value = breeze;

      // Swirl builds with scroll speed and settles when the scrolling stops.
      const want = Math.min(2.2, Math.max(0, Math.abs(scrollSpeed) - 0.6) * 0.9);
      swirl += (want - swirl) * (1 - Math.exp(-delta * (want > swirl ? 4 : 1.2)));
      uniforms.uSwirl.value = swirl;
      uniforms.uSwirlAxis.value.copy(forward);
      uniforms.uSwirlCentre.value.copy(camera.position).addScaledVector(forward, 10);

      const s = (time.value - stormStart) / STORM_SECONDS;
      uniforms.uStorm.value = s < 0 || s > 1 ? 0 : Math.sin(Math.PI * s) ** 0.6;
    },
    burstAt(camera, x, y, trees, seconds) {
      void seconds;
      ray.origin.setFromMatrixPosition(camera.matrixWorld);
      ray.direction.set(x, y, 0.5).unproject(camera).sub(ray.origin).normalize();
      let best = Infinity;
      const hit = new Vector3();
      const at = new Vector3();
      const sphere = new Sphere();
      trees.forEach((base, i) => {
        // The last entry is the great old tree: a bigger, higher canopy.
        const great = i === trees.length - 1;
        const centre = at.copy(base).setY(great ? 8 : 5);
        const radius = great ? 8.5 : 4.5;
        const p = ray.intersectSphere(sphere.set(centre, radius), new Vector3());
        if (p) {
          const d = p.distanceTo(ray.origin);
          if (d < best && d < 80) { best = d; hit.copy(p); }
        }
      });
      if (best === Infinity) return false;
      origins[nextBurst].copy(hit);
      starts[nextBurst] = time.value;
      nextBurst = (nextBurst + 1) % BURSTS;
      return true;
    },
    storm() {
      stormStart = time.value;
    },
    dispose() {
      object.dispose();
      burst.dispose();
      geometry.dispose();
      burstGeometry.dispose();
      material.dispose();
      burstMaterial.dispose();
    },
  };
}
