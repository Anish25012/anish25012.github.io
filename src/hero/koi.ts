import { Group, Mesh, Plane, PlaneGeometry, ShaderMaterial, Vector3, type Ray } from 'three';

/**
 * Easter egg: now and then a faint koi shadow glides under the lake's surface;
 * clicking or tapping it makes it splash and dart away.
 */
export interface Koi {
  group: Group;
  /** `seconds` is scene time (frozen with reduced motion). */
  update(seconds: number): void;
  /** True if the ray hits the koi while it is visible. */
  pick(ray: Ray): boolean;
  splash(seconds: number): void;
  dispose(): void;
}

export interface KoiOptions {
  /** The lake area it may swim in, in world metres (the same band as the floating lanterns). */
  xRange: [number, number];
  zRange: [number, number];
}

// The lake is opaque. Lay a soft shadow just above it, in local metres.
const surface = new Plane(new Vector3(0, 1, 0), -0.012);
const opacity = 0.46;
const fragmentShader = /* glsl */ `
  varying vec2 point;
  uniform float phase;
  uniform float strength;
  uniform float splashAge;

  float oval(vec2 p, vec2 radius) {
    return 1.0 - smoothstep(0.72, 1.16, length(p / radius));
  }

  void main() {
    // Keep the ripple at the point of surprise while the fish darts ahead.
    float t = max(0.0, splashAge);
    vec2 p = point - vec2(3.0 * t, 0.0);
    float bend = smoothstep(-0.4, 1.7, -p.x);
    p.y += 0.34 * bend * sin(phase + 2.2 * p.x);
    float body = oval(p - vec2(0.32, 0.0), vec2(1.23, 0.46 + 0.12 * max(-1.0, p.x)));
    vec2 fin = vec2(p.x - 0.34, abs(p.y) - 0.43);
    fin.x += fin.y * 0.85;
    float fins = oval(fin, vec2(0.21, 0.31));
    vec2 tail = vec2(p.x + 1.14, abs(p.y) - 0.17);
    tail.y += tail.x * 0.43;
    float fork = oval(tail, vec2(0.56, 0.17));
    float shadow = max(body, 0.8 * max(fins, fork)) * strength;
    float ripple = 0.0;
    if (splashAge >= 0.0) {
      float d = abs(length(point) - (0.14 + 1.8 * t));
      ripple = (1.0 - smoothstep(0.01, 0.09, d)) * (1.0 - t) * 0.68;
    }
    gl_FragColor = vec4(mix(vec3(0.002), vec3(1.0, 0.86, 0.65), ripple), max(shadow, ripple));
  }
`;

export function createKoi({ xRange, zRange }: KoiOptions): Koi {
  const group = new Group();
  group.name = 'koi';
  group.visible = false;
  const uniforms = { phase: { value: 0 }, strength: { value: 0 }, splashAge: { value: -1 } };
  const material = new ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, fragmentShader,
    vertexShader: /* glsl */ `
      varying vec2 point;
      void main() {
        point = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
  });
  const mesh = new Mesh(new PlaneGeometry(8, 4.2), material);
  mesh.rotation.x = -Math.PI / 2;
  group.add(mesh);

  const motion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  const hit = new Vector3();
  let next = 20 + Math.random() * 20;
  let start = 0;
  let duration = 0;
  let direction = 1;
  let depth = 0;
  let startled: number | undefined;
  // Cross the near water in front of the jetty, including the narrow phone crop.
  const centre = xRange[0] + (xRange[1] - xRange[0]) * 0.3;
  const span = Math.min(12, (xRange[1] - xRange[0]) * 0.55);

  function update(seconds: number) {
    if (motion?.matches) {
      group.visible = false;
      duration = 0;
      startled = undefined;
      return;
    }
    if (seconds >= next) {
      start = seconds;
      next = start + 30 + Math.random() * 30;
      duration = 8 + Math.random() * 4;
      direction = Math.random() < 0.5 ? -1 : 1;
      depth = zRange[1] - 2 - Math.random() * 2;
      startled = undefined;
      uniforms.splashAge.value = -1;
    }
    const age = seconds - start;
    if (startled !== undefined) {
      const t = seconds - startled;
      group.visible = t < 1;
      if (!group.visible) {
        startled = undefined;
        duration = 0;
        return;
      }
      uniforms.splashAge.value = t;
      uniforms.phase.value = (startled - start) * 4 + t * 15;
      uniforms.strength.value = opacity * Math.max(0, 1 - t / 0.7);
      return;
    }
    group.visible = age < duration;
    if (!group.visible) return;
    const u = age / duration;
    const arc = Math.PI * u;
    group.position.set(centre + direction * span * (u - 0.5), -surface.constant, depth + 1.8 * Math.sin(arc));
    group.rotation.y = Math.atan2(-1.8 * Math.PI * Math.cos(arc), direction * span);
    uniforms.phase.value = age * 4;
    uniforms.strength.value = opacity * Math.min(1, age, duration - age);
  }

  return {
    group,
    update,
    pick(ray) {
      if (!group.visible || startled !== undefined || uniforms.strength.value < 0.02) return false;
      if (!ray.intersectPlane(surface, hit)) return false;
      mesh.worldToLocal(hit);
      // Pad the silhouette across its narrow, foreshortened axis for taps.
      return (hit.x / 2.05) ** 2 + (hit.y / 1.15) ** 2 <= 1;
    },
    splash(seconds) {
      if (group.visible && startled === undefined) startled = seconds;
    },
    dispose() {
      mesh.geometry.dispose();
      material.dispose();
    },
  };
}
