import {
  BlendFunction,
  BloomEffect,
  DepthOfFieldEffect,
  Effect,
  EffectAttribute,
  EffectComposer,
  EffectPass,
  GodRaysEffect,
  KernelSize,
  RenderPass,
  SMAAEffect,
  SMAAPreset,
  ToneMappingEffect,
  ToneMappingMode,
} from 'postprocessing';
import {
  Color,
  HalfFloatType,
  Mesh,
  MeshBasicMaterial,
  type PerspectiveCamera,
  type Scene,
  SphereGeometry,
  Uniform,
  Vector2,
  Vector3,
  type WebGLRenderer,
} from 'three';
import { AtmosphereEffect } from '../hero/post';
import type { SharedUniforms } from '../hero/types';

/**
 * The sakura world's look: a soft, filmic image rather than a crisp render.
 *
 * scene (MSAA on the full tier) → haze that thickens with distance + light shafts
 * → depth of field on the far trees → a wide, low "diffusion" glow (like a mist
 * filter on a lens) and a tighter glow on lanterns → ACES → SMAA → colour grade,
 * vignette and fine film grain (→ a light sharpen, only when drawn below native).
 *
 * The expensive parts (shafts, depth of field, bloom) work at half resolution or on
 * mip chains, and the lite tier leaves out the shafts and the depth of field.
 */

const gradeShader = /* glsl */ `
uniform float uNight;
uniform float uGrain;
uniform float uVignette;
uniform float uSeed;

float grainHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 c = inputColor.rgb;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));

  // Lifted, slightly coloured blacks (plum by day, deep blue by night): a soft, filmic floor.
  vec3 lift = mix(vec3(0.018, 0.01, 0.02), vec3(0.008, 0.01, 0.03), uNight);
  c = c * (1.0 - lift) + lift;
  // Highlights lean peach by day and silver by night; shadows lean the other way.
  vec3 high = mix(vec3(1.04, 0.97, 0.92), vec3(0.94, 0.97, 1.05), uNight);
  vec3 low = mix(vec3(0.97, 0.95, 1.03), vec3(0.98, 0.96, 1.04), uNight);
  c *= mix(low, high, smoothstep(0.15, 0.85, l));
  // A touch less saturation and a gentle S-curve.
  c = mix(vec3(l), c, 0.92);
  c = mix(c, c * c * (3.0 - 2.0 * c), 0.18);

  // Vignette: an oval, soft and low.
  vec2 d = (uv - 0.5) * vec2(1.0, 0.82);
  c *= mix(1.0 - uVignette, 1.0, smoothstep(0.78, 0.2, length(d)));

  // Fine grain, a little stronger in the shadows, new every frame.
  float g = grainHash(gl_FragCoord.xy + uSeed * 517.0) + grainHash(gl_FragCoord.xy * 1.7 + uSeed * 131.0) - 1.0;
  c += g * uGrain * (0.55 + 0.45 * (1.0 - l));

  outputColor = vec4(c, inputColor.a);
}
`;

class GradeEffect extends Effect {
  constructor() {
    super('GradeEffect', gradeShader, {
      uniforms: new Map<string, Uniform>([
        ['uNight', new Uniform(0)],
        ['uGrain', new Uniform(0.022)],
        ['uVignette', new Uniform(0.28)],
        ['uSeed', new Uniform(0)],
      ]),
    });
  }
}

const sharpenShader = /* glsl */ `
uniform float uAmount;
uniform vec2 uTexel;
// A light contrast-adaptive sharpen: undoes the softness of upscaling without halos.
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 n = texture2D(inputBuffer, uv + vec2(0.0, uTexel.y)).rgb;
  vec3 s = texture2D(inputBuffer, uv - vec2(0.0, uTexel.y)).rgb;
  vec3 e = texture2D(inputBuffer, uv + vec2(uTexel.x, 0.0)).rgb;
  vec3 w = texture2D(inputBuffer, uv - vec2(uTexel.x, 0.0)).rgb;
  vec3 c = inputColor.rgb;
  vec3 mn = min(c, min(min(n, s), min(e, w)));
  vec3 mx = max(c, max(max(n, s), max(e, w)));
  vec3 k = sqrt(clamp(min(mn, 1.0 - mx) / max(mx, 1e-4), 0.0, 1.0)) * -uAmount;
  outputColor = vec4(clamp((c + (n + s + e + w) * k) / (1.0 + 4.0 * k), 0.0, 1.0), inputColor.a);
}
`;

class SharpenEffect extends Effect {
  constructor() {
    super('SharpenEffect', sharpenShader, {
      attributes: EffectAttribute.CONVOLUTION,
      uniforms: new Map<string, Uniform>([
        ['uAmount', new Uniform(0.12)],
        ['uTexel', new Uniform(new Vector2())],
      ]),
    });
  }
}

export interface WorldPostOptions {
  renderer: WebGLRenderer;
  scene: Scene;
  camera: PerspectiveCamera;
  shared: SharedUniforms;
  sunDirection: Vector3;
  moonDirection: Vector3;
  /** Full tier: MSAA, light shafts, depth of field, volumetric mist. */
  full: boolean;
  /** Development only: effects to leave out (shafts, focus, smaa, diffusion, glow, grade, msaa). */
  off?: string[];
}

export interface WorldPost {
  composer: EffectComposer;
  atmosphere: AtmosphereEffect;
  /** Per frame: 0 by day to 1 by night, and where the camera is looking. */
  update(night: number, focusDistance: number): void;
  render(deltaSeconds: number): void;
  setSize(width: number, height: number): void;
  dispose(): void;
}

export function createWorldPost(options: WorldPostOptions): WorldPost {
  const { renderer, scene, camera, full } = options;
  const off = new Set(options.off ?? []);
  const composer = new EffectComposer(renderer, { frameBufferType: HalfFloatType, multisampling: full && !off.has('msaa') ? 4 : 0 });
  composer.addPass(new RenderPass(scene, camera));

  const atmosphere = new AtmosphereEffect({
    shared: options.shared, camera, sunDirection: options.sunDirection, moonDirection: options.moonDirection, volumetric: full && !off.has('mist'), mistSteps: 3,
  });

  // Light shafts: a bright disc where the sun (or moon) is, blurred out radially and
  // cut by whatever stands in front of it — the canopy.
  const lightDisc = new Mesh(
    new SphereGeometry(1, 16, 8),
    new MeshBasicMaterial({ color: new Color(1.0, 0.82, 0.62), transparent: true, depthWrite: false, fog: false, toneMapped: false }),
  );
  lightDisc.frustumCulled = false;
  const shafts = full && !off.has('shafts')
    ? new GodRaysEffect(camera, lightDisc, {
      blendFunction: BlendFunction.SCREEN,
      samples: 48,
      density: 0.94,
      decay: 0.93,
      weight: 0.42,
      exposure: 0.36,
      clampMax: 0.9,
      resolutionScale: 0.5,
      kernelSize: KernelSize.SMALL,
      blur: true,
    })
    : null;

  // Soft focus on the distance (and on blossom right in front of the lens).
  const focus = full && !off.has('focus')
    ? new DepthOfFieldEffect(camera, { focusDistance: 20, focusRange: 26, bokehScale: 2.2, resolutionScale: 0.35 })
    : null;
  // One pass: depth of field first (it blurs the bare scene), then the haze and the shafts
  // go on top, so far trees are both soft and hazed.
  composer.addPass(new EffectPass(camera, ...[focus, atmosphere, shafts].filter((e) => e !== null)));

  // One wide, soft glow: faint over everything bright (the mist-filter look), strong on
  // the lanterns and the moonlit blossom.
  const diffusion = new BloomEffect({ mipmapBlur: true, luminanceThreshold: 0.6, luminanceSmoothing: 0.7, intensity: 0.45, radius: 0.88 });
  // Glow, tone mapping, then the grade (lift, split tone, vignette, grain) in one pass.
  const grade = new GradeEffect();
  composer.addPass(new EffectPass(camera, ...[
    off.has('diffusion') ? null : diffusion,
    new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC }),
    off.has('grade') ? null : grade,
  ].filter((e) => e !== null)));

  // Only when drawn below the screen's own resolution: a light sharpen after upscaling.
  const sharpen = new SharpenEffect();
  const sharpenPass = new EffectPass(camera, sharpen);
  sharpenPass.enabled = false;
  composer.addPass(sharpenPass);

  // SMAA last, always on: the composer draws its last pass to the screen. (The grain is
  // far below SMAA's edge threshold, so it is left alone.)
  const smaa = new SMAAEffect({ preset: SMAAPreset.HIGH });
  if (off.has('smaa')) smaa.blendMode.opacity.value = 0;
  composer.addPass(new EffectPass(camera, smaa));

  const lightPos = new Vector3();
  const sun = new Color(1.0, 0.8, 0.6);
  const moon = new Color(0.55, 0.62, 0.9);
  let frame = 0;

  return {
    composer,
    atmosphere,
    update(night, focusDistance) {
      // The shafts follow the sun by day and the moon (much fainter) by night.
      const dir = night < 0.5 ? options.sunDirection : options.moonDirection;
      lightPos.copy(camera.position).addScaledVector(dir, 900);
      lightDisc.position.copy(lightPos);
      lightDisc.scale.setScalar(night < 0.5 ? 70 : 28);
      lightDisc.updateMatrixWorld();
      (lightDisc.material as MeshBasicMaterial).color.copy(sun).lerp(moon, night);
      if (shafts) shafts.blendMode.opacity.value = night < 0.5 ? 1 - night * 1.6 : (night - 0.5) * 0.5;
      if (focus) {
        focus.cocMaterial.focusDistance = focusDistance;
        focus.cocMaterial.focusRange = Math.max(18, focusDistance * 1.2);
      }
      // By night the diffusion glow takes a little more of the frame: moonlit, dreamy.
      diffusion.intensity = 0.45 + night * 0.25;
      grade.uniforms.get('uNight')!.value = night;
      grade.uniforms.get('uSeed')!.value = (frame++ % 64) / 64;
    },
    render(delta) {
      composer.render(delta);
    },
    setSize(width, height) {
      composer.setSize(width, height, false);
      const buffer = renderer.getDrawingBufferSize(new Vector2());
      sharpen.uniforms.get('uTexel')!.value.set(1 / buffer.x, 1 / buffer.y);
      sharpenPass.enabled = renderer.getPixelRatio() < (window.devicePixelRatio || 1) - 0.01;
    },
    dispose() {
      composer.dispose();
      lightDisc.geometry.dispose();
      (lightDisc.material as MeshBasicMaterial).dispose();
    },
  };
}
