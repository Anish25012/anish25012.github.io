import {
  BlendFunction,
  BloomEffect,
  Effect,
  EffectAttribute,
  EffectComposer,
  EffectPass,
  KernelSize,
  RenderPass,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
} from 'postprocessing';
import {
  Color,
  HalfFloatType,
  Matrix4,
  type PerspectiveCamera,
  type Scene,
  Uniform,
  Vector3,
  type WebGLRenderer,
} from 'three';
import type { SharedUniforms } from './types';

const atmosphereShader = /* glsl */ `
uniform mat4 uInvProj;
uniform mat4 uCamWorld;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uMoonDir;
uniform vec3 uHazeDay;
uniform vec3 uHazeNight;
uniform vec3 uSunGlow;
uniform vec3 uMoonGlow;
uniform vec3 uSeamColour;
uniform float uDensity;
uniform float uFalloff;
uniform float uMist;
uniform float uSeam;
uniform float uSeamWidth;
uniform float uTime;

float hash13( vec3 p ) {
  p = fract( p * 0.1031 );
  p += dot( p, p.zyx + 31.32 );
  return fract( ( p.x + p.y ) * p.z );
}
float noise3( vec3 p ) {
  vec3 i = floor( p ), f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( mix( hash13( i ), hash13( i + vec3( 1, 0, 0 ) ), f.x ),
                   mix( hash13( i + vec3( 0, 1, 0 ) ), hash13( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
              mix( mix( hash13( i + vec3( 0, 0, 1 ) ), hash13( i + vec3( 1, 0, 1 ) ), f.x ),
                   mix( hash13( i + vec3( 0, 1, 1 ) ), hash13( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z );
}

// Henyey-Greenstein phase: how much light scatters towards the eye from a light ahead.
float phase( float cosTheta, float g ) {
  float g2 = g * g;
  return ( 1.0 - g2 ) / ( 4.0 * PI * pow( 1.0 + g2 - 2.0 * g * cosTheta, 1.5 ) );
}

void mainImage( const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor ) {
  vec4 view = uInvProj * vec4( vec3( uv, depth ) * 2.0 - 1.0, 1.0 );
  view /= view.w;
  vec3 world = ( uCamWorld * view ).xyz;
  vec3 ray = world - uCamPos;
  float dist = length( ray );
  vec3 dir = ray / dist;
  bool sky = depth > 0.999999; // nothing drawn here but the sky (camera near plane 0.5 m)

  // Exponential height fog, integrated exactly along the ray. Rays into the sky
  // pass through a finite amount of fog, which gives the horizon its haze.
  float dy = abs( dir.y ) < 1e-3 ? 1e-3 : dir.y;
  float base = uDensity * exp( - uFalloff * uCamPos.y );
  float optical = sky
    ? ( dy > 0.0 ? base / ( uFalloff * dy ) : base * 6000.0 )
    : base * ( 1.0 - exp( - uFalloff * dy * dist ) ) / ( uFalloff * dy );

  #ifdef VOLUMETRIC
    // Low mist over the water: march a few steps through drifting noise.
    float reach = min( sky ? 160.0 : dist, 160.0 );
    float stepLen = reach / float( MIST_STEPS );
    float jitter = hash13( vec3( gl_FragCoord.xy, uTime ) );
    float mist = 0.0;
    for ( int i = 0; i < MIST_STEPS; i++ ) {
      vec3 p = uCamPos + dir * ( ( float( i ) + jitter ) * stepLen );
      float layer = exp( - max( p.y, 0.0 ) / 1.6 );
      vec3 q = p * vec3( 0.045, 0.16, 0.045 ) + vec3( uTime * 0.03, 0.0, uTime * 0.012 );
      #if MIST_STEPS > 4
        float wisps = smoothstep( 0.35, 0.85, noise3( q ) * 0.65 + noise3( q * 2.7 ) * 0.35 );
      #else
        float wisps = smoothstep( 0.3, 0.8, noise3( q ) );
      #endif
      mist += layer * wisps * stepLen;
    }
    optical += mist * uMist;
  #endif

  float transmittance = exp( - optical );
  float n = smoothstep( uSeam - uSeamWidth, uSeam + uSeamWidth, uv.x );

  // Light scattered by the haze: an even glow plus a forward lobe round the sun or moon.
  vec3 dayScatter = uHazeDay * 0.55 + uSunGlow * phase( dot( dir, uSunDir ), 0.7 ) * 0.9;
  vec3 nightScatter = uHazeNight + uMoonGlow * phase( dot( dir, uMoonDir ), 0.75 ) * 0.06;
  vec3 scatter = mix( dayScatter, nightScatter, n );
  vec3 colour = inputColor.rgb * transmittance + scatter * ( 1.0 - transmittance );

  // The seam: a soft column of dawn light where day meets night, brightest in the low haze.
  float glow = 1.0 - smoothstep( 0.0, uSeamWidth, abs( uv.x - uSeam ) );
  float low = 1.0 - smoothstep( 0.0, 0.5, abs( dir.y - 0.02 ) );
  colour += uSeamColour * glow * glow * ( 0.25 + 1.4 * low * ( 1.0 - transmittance * 0.6 ) );

  outputColor = vec4( colour, inputColor.a );
}
`;

export interface AtmosphereOptions {
  shared: SharedUniforms;
  camera: PerspectiveCamera;
  sunDirection: Vector3;
  moonDirection: Vector3;
  volumetric: boolean;
  /** Ray-march steps for the low mist (8 by default; fewer is cheaper and simpler). */
  mistSteps?: number;
}

/** Height fog, low mist and the seam glow, in one full-screen pass. */
export class AtmosphereEffect extends Effect {
  private readonly cam: PerspectiveCamera;

  constructor(options: AtmosphereOptions) {
    const { shared } = options;
    super('AtmosphereEffect', atmosphereShader, {
      attributes: EffectAttribute.DEPTH,
      defines: options.volumetric ? new Map([['VOLUMETRIC', '1'], ['MIST_STEPS', String(options.mistSteps ?? 8)]]) : undefined,
      uniforms: new Map<string, Uniform>([
        ['uInvProj', new Uniform(new Matrix4())],
        ['uCamWorld', new Uniform(new Matrix4())],
        ['uCamPos', new Uniform(new Vector3())],
        ['uSunDir', new Uniform(options.sunDirection)],
        ['uMoonDir', new Uniform(options.moonDirection)],
        ['uHazeDay', new Uniform(new Color(1.0, 0.6, 0.38))],
        ['uHazeNight', new Uniform(new Color(0.05, 0.035, 0.07))],
        ['uSunGlow', new Uniform(new Color(1.0, 0.62, 0.32))],
        ['uMoonGlow', new Uniform(new Color(0.45, 0.48, 0.7))],
        ['uSeamColour', new Uniform(new Color(1.0, 0.68, 0.42))],
        ['uDensity', new Uniform(0.0012)],
        ['uFalloff', new Uniform(0.02)],
        ['uMist', new Uniform(0.035)],
        // Shared by reference so the seam lines up with the scene.
        ['uSeam', shared.uSeam as Uniform<number>],
        ['uSeamWidth', shared.uSeamWidth as Uniform<number>],
        ['uTime', shared.uTime as Uniform<number>],
      ]),
    });
    this.cam = options.camera;
  }

  override update(): void {
    const u = this.uniforms;
    (u.get('uInvProj')!.value as Matrix4).copy(this.cam.projectionMatrixInverse);
    (u.get('uCamWorld')!.value as Matrix4).copy(this.cam.matrixWorld);
    (u.get('uCamPos')!.value as Vector3).setFromMatrixPosition(this.cam.matrixWorld);
  }
}

export interface PostOptions extends AtmosphereOptions {
  renderer: WebGLRenderer;
  scene: Scene;
  bloom: boolean;
  multisampling: number;
}

export interface Post {
  composer: EffectComposer;
  atmosphere: AtmosphereEffect;
  render(deltaSeconds: number): void;
  setSize(width: number, height: number): void;
  dispose(): void;
}

/**
 * Scene → atmosphere → bloom, tone mapping and vignette. The scene is drawn into
 * a half-float buffer so the lanterns and the sun keep their HDR brightness for bloom.
 */
export function createPost(options: PostOptions): Post {
  const { renderer, scene, camera } = options;
  const composer = new EffectComposer(renderer, {
    frameBufferType: HalfFloatType,
    multisampling: options.multisampling,
  });
  composer.addPass(new RenderPass(scene, camera));

  const atmosphere = new AtmosphereEffect(options);
  composer.addPass(new EffectPass(camera, atmosphere));

  const finish = [];
  if (options.bloom) {
    finish.push(new BloomEffect({
      mipmapBlur: true,
      // A high, soft threshold: with a hard edge at 1.1 the bright dawn haze round the
      // sun crossed it in rings, which bloomed into pink and green arcs.
      luminanceThreshold: 1.5,
      luminanceSmoothing: 0.9,
      intensity: 0.9,
      radius: 0.78,
      kernelSize: KernelSize.LARGE,
    }));
  }
  finish.push(
    new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC }),
    new VignetteEffect({ offset: 0.32, darkness: 0.55, blendFunction: BlendFunction.NORMAL }),
  );
  const finishPass = new EffectPass(camera, ...finish);
  finishPass.dithering = true; // hides banding in the soft gradients of the sky and haze
  composer.addPass(finishPass);

  return {
    composer,
    atmosphere,
    render(delta) {
      composer.render(delta);
    },
    setSize(width, height) {
      composer.setSize(width, height, false);
    },
    dispose() {
      composer.dispose();
    },
  };
}
