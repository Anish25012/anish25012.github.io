import {
  type Box3,
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  InstancedMesh,
  ShaderMaterial,
  Vector3,
} from 'three';
import { DAYNIGHT_FUNCTIONS, DAYNIGHT_UNIFORMS } from './glsl';
import type { SharedUniforms } from './types';

/** Fix the volume and capacity up front so quality changes can reuse the buffers. */
export interface PetalOptions {
  /** Shared by reference so the seam stays aligned with the rest of the scene. */
  uniforms: SharedUniforms;
  /** Initial number of petals and maximum capacity. */
  count: number;
  /** World-space wrapping volume in metres. */
  bounds: Box3;
  /** Average drift in metres per second. Defaults to (0.35, -0.55, 0.1). */
  wind?: Vector3;
  /** Petal length in metres. Defaults to 0.06. */
  size?: number;
  /** Reproduce the same distribution across scene loads. Defaults to 1. */
  seed?: number;
}

/** Scene controls that leave individual petal motion on the GPU. */
export interface Petals {
  /** Add directly to the scene as the shader uses world-space coordinates. */
  object: InstancedMesh;
  /** Show the first n petals, clamped to capacity, without reallocating. */
  setCount(n: number): void;
  /** Hold the current pose for reduced motion. */
  setFrozen(frozen: boolean): void;
  /** A gust of wind that sweeps the petals along and swirls them for a few seconds ("hanami"). */
  gust(elapsedSeconds: number): void;
  /** Supply elapsed scene seconds even while frozen to avoid a jump on resuming. */
  update(elapsedSeconds: number): void;
  dispose(): void;
}

/** One petal: a cupped, notched outline. Shared with the sakura world's petals. */
export function petalGeometry(size: number): BufferGeometry {
  // Trace the right edge from the base to the cleft, then mirror it.
  const edge = [
    [0, -0.5], [0.13, -0.43], [0.24, -0.29], [0.32, -0.1], [0.35, 0.1],
    [0.32, 0.29], [0.24, 0.43], [0.14, 0.5], [0.065, 0.49], [0, 0.4],
  ];
  const outline = edge.concat(edge.slice(1, -1).reverse().map(([x, y]) => [-x, y]));
  const positions = [0, 0, 0];
  const radii = [0];
  const indices: number[] = [];

  // An inner ring rounds the cup. The radial coordinate follows the notch
  // so the entire rim gets the same pink, even where it curves inwards.
  for (const radius of [0.5, 1]) {
    for (const [x, y] of outline) {
      const z = 0.55 * x * x + 0.12 * y * y;
      positions.push(size * radius * x, size * radius * y, size * radius * radius * z);
      radii.push(radius);
    }
  }

  const ring = outline.length;
  for (let i = 0; i < ring; i++) {
    const a = 1 + i;
    const b = 1 + (i + 1) % ring;
    indices.push(0, a, b, a, a + ring, b + ring, a, b + ring, b);
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('aRadius', new Float32BufferAttribute(radii, 1));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let x = Math.imul(seed ^ (seed >>> 15), seed | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

export function addInstances(geometry: BufferGeometry, count: number, bounds: Box3, seed: number) {
  function attribute(name: string, width = 1) {
    const buffer = new InstancedBufferAttribute(new Float32Array(count * width), width);
    geometry.setAttribute(name, buffer);
    return buffer;
  }

  const start = attribute('aStart', 3);
  const phase = attribute('aPhase');
  const speed = attribute('aSpeed');
  const axis = attribute('aTumbleAxis', 3);
  const tumbleSpeed = attribute('aTumbleSpeed');
  const variation = attribute('aVariation');
  const glow = attribute('aGlow');
  const random = mulberry32(seed);
  const extent = bounds.getSize(new Vector3());
  const point = new Vector3();
  for (let i = 0; i < count; i++) {
    point.set(random(), random(), random()).multiply(extent).add(bounds.min);
    start.setXYZ(i, point.x, point.y, point.z);
    phase.setX(i, random() * 2 * Math.PI);
    speed.setX(i, 0.6 + random() * 0.8);

    // Uniform height and azimuth sample the unit sphere without polar bias.
    const z = random() * 2 - 1;
    const angle = random() * 2 * Math.PI;
    const r = Math.sqrt(1 - z * z);
    axis.setXYZ(i, r * Math.cos(angle), r * Math.sin(angle), z);
    tumbleSpeed.setX(i, 0.45 + random() * 1.1);
    variation.setX(i, random());
    glow.setX(i, 0.4 + random() * 0.6);
  }
}

const vertexShader = /* glsl */ `
uniform float uPetalTime;
uniform vec3 uWind;
uniform vec3 uBoundsMin;
uniform vec3 uBoundsSize;
uniform float uStorm;
uniform float uStormTime;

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
  vec3 centre = aStart + uWind * aSpeed * t;
  centre += vec3(0.25 * sin(0.73 * t + aPhase), 0.045 * flutter,
                 0.22 * cos(0.51 * t + aPhase));
  centre = uBoundsMin + mod(centre - uBoundsMin, uBoundsSize);
  // The hanami gust: a displacement that rises and settles back, so nothing jumps.
  if (uStorm > 0.0) {
    float st = uStormTime * (0.8 + aSpeed);
    vec3 swirl = vec3(cos(aPhase * 3.0 + st * 2.4), 0.7 * sin(aPhase * 5.0 + st * 1.9), sin(aPhase * 3.0 + st * 2.4));
    centre += uStorm * (vec3(3.2, 1.1, 0.6) * (0.5 + aSpeed) + swirl * 1.4);
  }

  float angle = aPhase + aTumbleSpeed * t + 0.2 * flutter;
  float c = cos(angle);
  float s = sin(angle);
  vec3 offset = rotateAxis(position, aTumbleAxis, c, s);
  vNormal = rotateAxis(normal, aTumbleAxis, c, s);
  vRadius = aRadius;
  vVariation = aVariation;
  vGlow = aGlow;
  gl_Position = projectionMatrix * viewMatrix * vec4(centre + offset, 1.0);
}
`;

/** Petal colour, day and night. Shared with the sakura world's petals. */
export const petalFragmentShader = /* glsl */ `
${DAYNIGHT_UNIFORMS}
${DAYNIGHT_FUNCTIONS}

uniform vec3 uEdge;
uniform vec3 uCentre;
uniform vec3 uDawn;
uniform vec3 uAmber;

varying vec3 vNormal;
varying float vRadius;
varying float vVariation;
varying float vGlow;

void main() {
  vec3 base = mix(uCentre, uEdge, smoothstep(0.0, 1.0, vRadius));
  base *= vec3(1.0, 1.0 - 0.09 * vVariation, 1.0 - 0.04 * vVariation);

  vec3 faceNormal = normalize(gl_FrontFacing ? vNormal : -vNormal);
  float incidence = dot(faceNormal, normalize(vec3(0.4, 0.8, 0.3)));
  float diffuse = max(0.0, (incidence + 0.5) / 1.5);
  float transmission = 0.55 * max(0.0, -incidence);
  vec3 day = base * (vec3(0.45) + uDawn * (0.65 * diffuse + transmission));
  vec3 night = day * 0.25 + uAmber * 2.5 * vGlow;
  float n = nightFactor(gl_FragCoord.xy);
  vec3 colour = mix(day, night, n);
  colour += seamGlow(gl_FragCoord.xy) * 1.5 * vec3(1.0, 0.86, 0.7);
  gl_FragColor = vec4(colour, 1.0);
}
`;

/** Draw the whole fall in one pass with an independent clock for reduced motion. */
export function createPetals(options: PetalOptions): Petals {
  const { count, bounds, size = 0.06, seed = 1 } = options;
  const geometry = petalGeometry(size);
  addInstances(geometry, count, bounds, seed);

  const time = { value: 0 };
  const material = new ShaderMaterial({
    uniforms: {
      ...options.uniforms,
      uPetalTime: time,
      uWind: { value: options.wind ?? new Vector3(0.35, -0.55, 0.1) },
      uBoundsMin: { value: bounds.min.clone() },
      uBoundsSize: { value: bounds.getSize(new Vector3()) },
      uStorm: { value: 0 },
      uStormTime: { value: 0 },
      // Three's colour management converts sRGB hex values to linear RGB.
      uEdge: { value: new Color(0xf7c6d0) },
      uCentre: { value: new Color(0xfff0f3) },
      uDawn: { value: new Color(0xffe1c2) },
      uAmber: { value: new Color(0xffb45c) },
    },
    vertexShader,
    fragmentShader: petalFragmentShader,
    side: DoubleSide,
    toneMapped: false,
    fog: false,
    transparent: false,
    depthWrite: true,
  });

  // InstancedMesh initialises all matrices to identity. Only the shader moves them.
  const object = new InstancedMesh(geometry, material, count);
  object.frustumCulled = false;
  let previous = 0;
  let frozen = false;
  let gustAt = -Infinity;
  /** Rises over 0.6 s, holds, and settles by 5.5 s. */
  const envelope = (s: number) => (s < 0 || s > 5.5 ? 0 : Math.min(1, s / 0.6) * Math.min(1, (5.5 - s) / 3.5) ** 2);
  return {
    object,
    setCount(n) {
      object.count = Math.max(0, Math.min(count, Math.floor(n)));
    },
    setFrozen(value) {
      frozen = value;
    },
    gust(elapsedSeconds) {
      if (!frozen) gustAt = elapsedSeconds;
    },
    update(elapsedSeconds) {
      const delta = elapsedSeconds - previous;
      previous = elapsedSeconds;
      if (!frozen && delta > 0) time.value += delta;
      const since = elapsedSeconds - gustAt;
      material.uniforms.uStorm.value = frozen ? 0 : envelope(since);
      material.uniforms.uStormTime.value = Math.max(0, since);
    },
    dispose() {
      object.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}
