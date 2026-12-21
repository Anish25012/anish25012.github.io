/**
 * The Aurora → Java transition: a ribbon of sound waves. An aurora-coloured band, with
 * bright waveform lines running along it like an oscilloscope, streams out of Aurora's
 * book and flows down the path just beneath the camera, so the flight seems to ride it.
 *
 * The band's centre line is set once per transition (setPath); its waves, twist and the
 * part of it that shows (from `tail` to `head`, both 0..1 along it) move in the shader.
 */
import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  NormalBlending,
  ShaderMaterial,
  Vector3,
} from 'three';

export interface SoundRibbon {
  /** The ribbon (its veil, with the lines as a child): add this to the scene. */
  readonly mesh: Mesh;
  /** The centre line, as points evenly spread along it (at least 2). */
  setPath(points: Vector3[]): void;
  update(state: { head: number; tail: number; seconds: number; night: number; opacity: number }): void;
  dispose(): void;
}

const SEGMENTS = 220;
const WIDTH = 0.62;

const vertex = /* glsl */ `
attribute vec3 aSide;
attribute float aU;
attribute float aV;
uniform float uTime;
uniform float uHead;
uniform float uTail;
varying float vU;
varying float vV;
varying float vShow;

void main() {
  float u = aU;
  vec3 up = vec3(0.0, 1.0, 0.0);
  // A slow twist, so it reads as a ribbon and not a road.
  float twist = 0.55 * sin(u * 9.0 - uTime * 1.3);
  vec3 across = aSide * cos(twist) + up * sin(twist);
  // It undulates like a sound wave, larger in the middle of its length.
  float swell = sin(3.14159 * clamp(u, 0.0, 1.0));
  float wave = 0.16 * sin(u * 31.0 - uTime * 6.0) + 0.22 * sin(u * 11.0 - uTime * 2.6);
  vec3 p = position + up * wave * (0.4 + 0.6 * swell) + across * aV * ${WIDTH.toFixed(2)} * (0.6 + 0.4 * swell);
  vU = u;
  vV = aV;
  // Shown from the tail to a soft, bright head.
  vShow = (1.0 - smoothstep(uHead - 0.05, uHead, u)) * smoothstep(uTail, uTail + 0.1, u);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;

const fragment = /* glsl */ `
uniform float uTime;
uniform float uNight;
uniform float uOpacity;
uniform float uLines;
varying float vU;
varying float vV;
varying float vShow;

vec3 aurora(float x) {
  vec3 teal = vec3(0.0, 0.78, 0.6);
  vec3 violet = vec3(0.46, 0.22, 1.0);
  vec3 rose = vec3(1.0, 0.3, 0.56);
  // Distinct bands (a plain blend of the three would average to a pale lilac).
  float h = fract(x);
  vec3 c = mix(teal, violet, smoothstep(0.22, 0.42, h));
  c = mix(c, rose, smoothstep(0.55, 0.72, h));
  return mix(c, teal, smoothstep(0.84, 1.0, h));
}

void main() {
  if (vShow <= 0.001) discard;
  float band = 1.0 - smoothstep(0.55, 1.0, abs(vV));
  // Three waveform lines, each its own frequency, drifting along the band.
  float lines = 0.0;
  for (int i = 0; i < 3; i++) {
    float f = float(i);
    float y = 0.62 * sin(vU * (46.0 + f * 19.0) - uTime * (5.0 + f * 1.9) + f * 2.1)
      * (0.55 + 0.45 * sin(vU * 6.0 + f + uTime));
    lines += (1.0 - smoothstep(0.0, 0.1, abs(vV - y))) * (0.75 + 0.25 * f);
  }
  lines = min(lines, 1.0);
  vec3 colour = aurora(vU * 2.2 - uTime * 0.35 + vV * 0.06);
  // A coloured veil with brighter lines of the same colour (only their cores pale).
  float core = smoothstep(0.6, 1.0, lines);
  float day = 1.0 - uNight;
  // By day a paler, denser veil: it writes its depth, so the haze behind it is lifted
  // and a thin dark veil would look dirty against the bright grove.
  vec3 veil = mix(colour, vec3(1.0, 0.97, 0.95), 0.4 * day);
  float shimmer = 0.6 + 0.4 * sin(vU * 40.0 - uTime * 4.0);
  vec3 c = mix(veil * 0.85, colour * 1.1 + vec3(0.12) * core, lines);
  c *= mix(0.95, 1.15, uNight);
  // Two passes: the soft veil (no depth written, so the haze treats it like the air
  // around it) and the bright lines (depth written, so the haze leaves them crisp).
  float a = uLines > 0.5
    ? (lines > 0.2 ? 0.9 * lines : 0.0)
    : mix(0.5, 0.72, day) * band * mix(shimmer, 1.0, day * 0.6) * (1.0 - lines);
  a *= vShow * uOpacity;
  if (a < 0.04) discard;
  if (uLines < 0.5) c = veil * 0.85;
  gl_FragColor = vec4(c, a);
}
`;

export function createSoundRibbon(): SoundRibbon {
  const geometry = new BufferGeometry();
  const count = (SEGMENTS + 1) * 2;
  const positions = new Float32Array(count * 3);
  const sides = new Float32Array(count * 3);
  const us = new Float32Array(count);
  const vs = new Float32Array(count);
  const index: number[] = [];
  for (let i = 0; i <= SEGMENTS; i++) {
    for (let j = 0; j < 2; j++) {
      us[i * 2 + j] = i / SEGMENTS;
      vs[i * 2 + j] = j === 0 ? -1 : 1;
    }
    if (i < SEGMENTS) {
      const a = i * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('aSide', new Float32BufferAttribute(sides, 3));
  geometry.setAttribute('aU', new Float32BufferAttribute(us, 1));
  geometry.setAttribute('aV', new Float32BufferAttribute(vs, 1));
  geometry.setIndex(index);

  const uniforms = {
    uTime: { value: 0 },
    uHead: { value: 0 },
    uTail: { value: 0 },
    uNight: { value: 0 },
    uOpacity: { value: 0 },
    uLines: { value: 0 },
  };
  const material = new ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    uniforms,
    transparent: true,
    blending: NormalBlending,
    side: DoubleSide,
    depthWrite: false,
  });
  const lineMaterial = new ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    uniforms: { ...uniforms, uLines: { value: 1 } },
    transparent: true,
    blending: NormalBlending,
    side: DoubleSide,
    depthWrite: true,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;
  mesh.visible = false;
  const lineMesh = new Mesh(geometry, lineMaterial);
  lineMesh.frustumCulled = false;
  lineMesh.renderOrder = 11;
  mesh.add(lineMesh);

  const point = new Vector3();
  const tangent = new Vector3();
  const side = new Vector3();
  const up = new Vector3(0, 1, 0);

  return {
    mesh,
    setPath(points) {
      const n = points.length - 1;
      const position = geometry.getAttribute('position') as Float32BufferAttribute;
      const aside = geometry.getAttribute('aSide') as Float32BufferAttribute;
      for (let i = 0; i <= SEGMENTS; i++) {
        const f = (i / SEGMENTS) * n;
        const k = Math.min(n - 1, Math.floor(f));
        point.lerpVectors(points[k], points[k + 1], f - k);
        tangent.subVectors(points[k + 1], points[k]).normalize();
        side.crossVectors(tangent, up).normalize();
        for (let j = 0; j < 2; j++) {
          position.setXYZ(i * 2 + j, point.x, point.y, point.z);
          aside.setXYZ(i * 2 + j, side.x, side.y, side.z);
        }
      }
      position.needsUpdate = true;
      aside.needsUpdate = true;
    },
    update({ head, tail, seconds, night, opacity }) {
      const u = uniforms;
      u.uHead.value = head;
      u.uTail.value = tail;
      u.uTime.value = seconds;
      u.uNight.value = night;
      u.uOpacity.value = opacity;
      mesh.visible = opacity > 0.001 && head > tail;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      lineMaterial.dispose();
    },
  };
}
