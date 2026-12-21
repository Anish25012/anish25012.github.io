/**
 * The skills → contact transition: the ema plaques' paper ribbons stream from the rack
 * along the path to the torii, rippling in the wind, while lanterns on posts beside the
 * path light one by one (see createLanternRow).
 *
 * Each ribbon is a strip that runs along its own curve from the rack (P0), up over the
 * path (P1) to the torii's beam (P2); `head` (0..1) is how far along it its front has got.
 */
import {
  AdditiveBlending,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  ShaderMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  Vector3,
} from 'three';

export const STREAMER_COUNT = 7;
const SEGMENTS = 56;
const LENGTH = 0.13;

export interface Streamers {
  readonly mesh: Mesh;
  /** Each ribbon's curve: from, over, to. */
  setCurves(curves: { from: Vector3; over: Vector3; to: Vector3 }[]): void;
  update(state: { heads: number[]; seconds: number; night: number; opacity: number }): void;
  dispose(): void;
}

const vertex = /* glsl */ `
attribute float aStrip;
attribute float aS;
attribute float aV;
uniform vec3 uFrom[${STREAMER_COUNT}];
uniform vec3 uOver[${STREAMER_COUNT}];
uniform vec3 uTo[${STREAMER_COUNT}];
uniform float uHead[${STREAMER_COUNT}];
uniform float uTime;
varying float vV;
varying float vShow;
varying float vShade;
varying float vRed;

vec3 bezier(vec3 a, vec3 b, vec3 c, float t) {
  float m = 1.0 - t;
  return m * m * a + 2.0 * m * t * b + t * t * c;
}

void main() {
  int i = int(aStrip + 0.5);
  float head = uHead[i];
  // This vertex's place on the curve: the strip trails ${LENGTH.toFixed(2)} behind its head.
  float c = head - (1.0 - aS) * ${LENGTH.toFixed(2)};
  float t = clamp(c, 0.0, 1.0);
  vec3 a = uFrom[i];
  vec3 b = uOver[i];
  vec3 d = uTo[i];
  vec3 p = bezier(a, b, d, t);
  vec3 ahead = normalize(bezier(a, b, d, min(1.0, t + 0.01)) - bezier(a, b, d, max(0.0, t - 0.01)) + vec3(0.0, 0.0001, 0.0));
  vec3 side = normalize(cross(ahead, vec3(0.0, 1.0, 0.0)));
  vec3 normal = cross(side, ahead);
  // Ripples run back along it, stronger towards its free tail.
  float phase = c * 26.0 - uTime * 7.0 + aStrip * 1.7;
  float loose = 1.0 - aS * 0.6;
  p += normal * sin(phase) * 0.12 * loose + side * cos(phase * 0.6) * 0.08 * loose;
  float twist = 0.9 * sin(phase * 0.5);
  vec3 across = side * cos(twist) + normal * sin(twist);
  p += across * aV * 0.085;
  vV = aV;
  // Every third ribbon is vermilion (it shows against the bright haze by day).
  vRed = step(0.5, mod(aStrip, 3.0)) * step(mod(aStrip, 3.0), 1.5);
  vShow = step(0.0, c) * smoothstep(0.0, 0.08, aS);
  vShade = 0.72 + 0.28 * cos(twist);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;

const fragment = /* glsl */ `
uniform float uNight;
uniform float uOpacity;
varying float vV;
varying float vShow;
varying float vShade;
varying float vRed;

void main() {
  if (vShow <= 0.001) discard;
  // White paper with a vermilion edge, warmer and softly glowing at night.
  vec3 paper = mix(vec3(0.98, 0.95, 0.88), vec3(1.0, 0.86, 0.62), uNight);
  vec3 red = vec3(0.78, 0.2, 0.13);
  float edge = smoothstep(0.55, 0.72, abs(vV));
  vec3 body = mix(paper, red, vRed);
  vec3 trim = mix(red, vec3(0.95, 0.78, 0.42), vRed);
  vec3 c = mix(body, trim, edge) * vShade * mix(1.0, 1.25, uNight);
  gl_FragColor = vec4(c, uOpacity * vShow);
}
`;

export function createStreamers(): Streamers {
  const geometry = new BufferGeometry();
  const per = (SEGMENTS + 1) * 2;
  const count = per * STREAMER_COUNT;
  const strips = new Float32Array(count);
  const ss = new Float32Array(count);
  const vs = new Float32Array(count);
  const index: number[] = [];
  for (let s = 0; s < STREAMER_COUNT; s++) {
    for (let i = 0; i <= SEGMENTS; i++) {
      for (let j = 0; j < 2; j++) {
        const k = s * per + i * 2 + j;
        strips[k] = s;
        ss[k] = i / SEGMENTS;
        vs[k] = j === 0 ? -1 : 1;
      }
      if (i < SEGMENTS) {
        const a = s * per + i * 2;
        index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
  }
  geometry.setAttribute('position', new Float32BufferAttribute(new Float32Array(count * 3), 3));
  geometry.setAttribute('aStrip', new Float32BufferAttribute(strips, 1));
  geometry.setAttribute('aS', new Float32BufferAttribute(ss, 1));
  geometry.setAttribute('aV', new Float32BufferAttribute(vs, 1));
  geometry.setIndex(index);

  const vec3s = () => Array.from({ length: STREAMER_COUNT }, () => new Vector3());
  const material = new ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    uniforms: {
      uFrom: { value: vec3s() },
      uOver: { value: vec3s() },
      uTo: { value: vec3s() },
      uHead: { value: new Array<number>(STREAMER_COUNT).fill(0) },
      uTime: { value: 0 },
      uNight: { value: 0 },
      uOpacity: { value: 0 },
    },
    transparent: true,
    side: DoubleSide,
    depthWrite: true,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;
  mesh.visible = false;

  return {
    mesh,
    setCurves(curves) {
      const u = material.uniforms;
      curves.slice(0, STREAMER_COUNT).forEach((c, i) => {
        (u.uFrom.value as Vector3[])[i].copy(c.from);
        (u.uOver.value as Vector3[])[i].copy(c.over);
        (u.uTo.value as Vector3[])[i].copy(c.to);
      });
    },
    update({ heads, seconds, night, opacity }) {
      const u = material.uniforms;
      const h = u.uHead.value as number[];
      for (let i = 0; i < STREAMER_COUNT; i++) h[i] = heads[i] ?? 0;
      u.uTime.value = seconds;
      u.uNight.value = night;
      u.uOpacity.value = opacity;
      mesh.visible = opacity > 0.001 && heads.some((x) => x > 0);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

// ---- the lanterns along the last stretch of the path ---------------------------------

export interface LanternRow {
  readonly group: Group;
  readonly count: number;
  /** 0..1 for each lantern, in order along the path. */
  setLit(i: number, amount: number): void;
  setNight(amount: number): void;
  update(seconds: number): void;
  dispose(): void;
}

function glowTexture(): CanvasTexture | null {
  if (typeof document === 'undefined' || typeof CanvasRenderingContext2D === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, '#ffffffff');
  g.addColorStop(0.25, '#ffffff77');
  g.addColorStop(0.6, '#ffffff1c');
  g.addColorStop(1, '#ffffff00');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new CanvasTexture(canvas);
}

/** Paper lanterns (chōchin) on slim wooden posts, at the given ground points. */
export function createLanternRow(spots: Vector3[]): LanternRow {
  const group = new Group();
  const wood = new MeshStandardMaterial({ color: new Color(0.2, 0.12, 0.09), roughness: 0.85 });
  const cap = new MeshStandardMaterial({ color: new Color(0.1, 0.07, 0.06), roughness: 0.6, metalness: 0.2 });
  const post = new CylinderGeometry(0.035, 0.045, 1.6, 6);
  const arm = new CylinderGeometry(0.02, 0.02, 0.36, 5);
  const body = new SphereGeometry(0.17, 14, 10);
  const ring = new CylinderGeometry(0.1, 0.1, 0.035, 12);
  const halo = glowTexture();
  const lanterns = spots.map((spot, i) => {
    const paper = new MeshStandardMaterial({
      color: new Color(0.95, 0.88, 0.76),
      emissive: new Color(1, 0.55, 0.22),
      emissiveIntensity: 0,
      roughness: 0.75,
      side: DoubleSide,
    });
    const g = new Group();
    g.position.copy(spot);
    const p = new Mesh(post, wood);
    p.position.y = 0.8;
    const a = new Mesh(arm, wood);
    a.rotation.z = Math.PI / 2;
    a.position.set(0.16, 1.55, 0);
    const b = new Mesh(body, paper);
    b.scale.set(1, 1.3, 1);
    b.position.set(0.3, 1.2, 0);
    const top = new Mesh(ring, cap);
    top.position.set(0.3, 1.43, 0);
    const bottom = new Mesh(ring, cap);
    bottom.position.set(0.3, 0.97, 0);
    const glow = new Sprite(new SpriteMaterial({
      map: halo,
      color: new Color(1, 0.62, 0.3),
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
      opacity: 0,
    }));
    glow.scale.setScalar(1.6);
    glow.position.copy(b.position);
    glow.visible = false;
    g.add(p, a, b, top, bottom, glow);
    // Their arms reach out over the path.
    g.rotation.y = spot.x > 0 ? Math.PI : 0;
    group.add(g);
    return { paper, glow, lit: 0, phase: i * 1.9 };
  });
  let night = 0;
  let flicker = 1;

  const show = (l: (typeof lanterns)[number]) => {
    const k = l.lit * flicker;
    l.paper.emissiveIntensity = k * MathUtils.lerp(0.6, 2.4, night);
    l.glow.material.opacity = k * MathUtils.lerp(0.18, 0.85, night);
    l.glow.visible = k > 0.001 && halo !== null;
  };

  return {
    group,
    count: lanterns.length,
    setLit(i, amount) {
      const l = lanterns[i];
      if (!l) return;
      l.lit = MathUtils.clamp(amount, 0, 1);
      show(l);
    },
    setNight(amount) {
      night = MathUtils.clamp(amount, 0, 1);
      lanterns.forEach(show);
    },
    update(seconds) {
      lanterns.forEach((l) => {
        flicker = 1 + 0.06 * Math.sin(13 * seconds + l.phase) + 0.03 * Math.sin(29 * seconds + 2 * l.phase);
        show(l);
      });
      flicker = 1;
    },
    dispose() {
      wood.dispose();
      cap.dispose();
      post.dispose();
      arm.dispose();
      body.dispose();
      ring.dispose();
      halo?.dispose();
      lanterns.forEach((l) => { l.paper.dispose(); l.glow.material.dispose(); });
    },
  };
}
