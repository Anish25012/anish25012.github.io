import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  type PerspectiveCamera,
  Points,
  ShaderMaterial,
  Vector3,
} from 'three';
import { DAYNIGHT_FUNCTIONS, DAYNIGHT_UNIFORMS } from '../hero/glsl';
import type { SharedUniforms } from '../hero/types';
import { TEXT_MASK, type TextMaskUniforms } from './glsl';

/**
 * Fireflies drifting between the trees at night (invisible by day: they fade with
 * the world's own night blend). On request they gather into the character 灯
 * ("lantern", the site's seal) near a point on screen, hold it, then drift off.
 */
export interface Fireflies {
  object: Points;
  update(seconds: number, camera: PerspectiveCamera): void;
  gather(camera: PerspectiveCamera, x: number, y: number, seconds: number): void;
  dispose(): void;
}

const vertexShader = /* glsl */ `
uniform float uTime;
uniform float uGather;
uniform float uPixelRatio;
attribute vec3 aAnchor;
varying float vNear;
attribute vec3 aTarget;
attribute float aPhase;
varying float vBlink;
void main() {
  float t = uTime * (0.35 + 0.25 * fract(aPhase * 7.1));
  vec3 wander = aAnchor + vec3(sin(t + aPhase) * 1.6, sin(t * 1.3 + aPhase * 2.0) * 0.7, cos(t * 0.8 + aPhase) * 1.6);
  // Each firefly sets off a little after the others, so the character draws itself.
  float g = smoothstep(0.0, 1.0, clamp(uGather * 1.6 - fract(aPhase * 3.7) * 0.6, 0.0, 1.0));
  vec3 p = mix(wander, aTarget, g);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  // Small, nearly the same size at any distance: a point of light, not a ball.
  gl_PointSize = clamp(48.0 / -mv.z, 4.0, 9.0) * (1.0 + 0.3 * g) * uPixelRatio;
  // None close to the camera (gathered ones excepted: they're meant to be seen).
  vNear = max(smoothstep(5.0, 9.0, -mv.z), g);
  vBlink = mix(0.35 + 0.65 * pow(0.5 + 0.5 * sin(uTime * 2.3 + aPhase * 5.0), 3.0), 1.0, g);
}
`;

const fragmentShader = /* glsl */ `
${DAYNIGHT_UNIFORMS}
${DAYNIGHT_FUNCTIONS}
${TEXT_MASK}
varying float vBlink;
varying float vNear;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d2 = dot(c, c);
  // A sharp core and a faint halo.
  float light = exp(-d2 * 160.0) * 3.5 + exp(-d2 * 22.0) * 0.35;
  float n = nightFactor(gl_FragCoord.xy);
  vec3 colour = vec3(1.0, 0.93, 0.5) * light * vBlink * n * vNear * (1.0 - textCover(gl_FragCoord.xy));
  gl_FragColor = vec4(colour, 1.0);
}
`;

/** Points that fill the character 灯, from the site's own font, centred on (0, 0) in a unit square. */
function glyphPoints(count: number): [number, number][] {
  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return [];
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${size * 0.9}px "Zen Old Mincho", serif`;
  ctx.fillText('灯', size / 2, size / 2 + size * 0.04);
  const data = ctx.getImageData(0, 0, size, size).data;
  const filled: [number, number][] = [];
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      if (data[(y * size + x) * 4 + 3] > 128) filled.push([x / size - 0.5, 0.5 - y / size]);
    }
  }
  // Spread the fireflies evenly over the strokes.
  const out: [number, number][] = [];
  for (let i = 0; i < count; i++) out.push(filled[Math.floor((i * filled.length) / count)] ?? [0, 0]);
  return out;
}

export function createFireflies(options: { uniforms: SharedUniforms; mask: TextMaskUniforms; count: number; around: Vector3[] }): Fireflies {
  const { count } = options;
  const anchors = new Float32Array(count * 3);
  const targets = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  // Gather near the path, between the trees, at head height.
  const near = options.around.filter((p) => Math.abs(p.x) < 18);
  let s = 41;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < count; i++) {
    const base = near[i % Math.max(1, near.length)] ?? new Vector3();
    anchors.set([base.x * (0.75 + rand() * 0.5) + (rand() - 0.5) * 4, 0.6 + rand() * 2.8, base.z + (rand() - 0.5) * 8], i * 3);
    phases[i] = rand() * Math.PI * 2;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(count * 3), 3));
  geometry.setAttribute('aAnchor', new BufferAttribute(anchors, 3));
  const target = new BufferAttribute(targets, 3);
  geometry.setAttribute('aTarget', target);
  geometry.setAttribute('aPhase', new BufferAttribute(phases, 1));

  const gatherU = { value: 0 };
  const material = new ShaderMaterial({
    uniforms: { ...options.uniforms, ...options.mask, uGather: gatherU, uPixelRatio: { value: Math.min(2, window.devicePixelRatio || 1) } },
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    toneMapped: false,
  });
  const object = new Points(geometry, material);
  object.frustumCulled = false;

  let glyph: [number, number][] | null = null;
  let gatheredAt = -1000;
  const right = new Vector3();
  const up = new Vector3();
  const forward = new Vector3();

  return {
    object,
    update(seconds) {
      // Rise to the character over 1.6 s, hold for 3 s, drift apart over 2.5 s.
      const t = seconds - gatheredAt;
      gatherU.value = t < 0 ? 0 : t < 1.6 ? t / 1.6 : t < 4.6 ? 1 : Math.max(0, 1 - (t - 4.6) / 2.5);
    },
    gather(camera, x, y, seconds) {
      if (seconds - gatheredAt < 7) return;
      glyph ??= glyphPoints(count);
      // On a plane 7 m in front of the camera, centred under the pointer.
      const origin = camera.position.clone();
      const dir = new Vector3(x, y, 0.5).unproject(camera).sub(origin).normalize();
      const centre = origin.addScaledVector(dir, 7);
      camera.matrixWorld.extractBasis(right, up, forward);
      const size = 2.6;
      glyph.forEach(([gx, gy], i) => {
        const p = centre.clone().addScaledVector(right, gx * size).addScaledVector(up, gy * size);
        targets.set([p.x, p.y, p.z], i * 3);
      });
      target.needsUpdate = true;
      gatheredAt = seconds;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
