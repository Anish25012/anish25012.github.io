import { Color, PlaneGeometry, Vector3, type WebGLRenderer, type Scene, type Camera } from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { DAYNIGHT_FUNCTIONS, DAYNIGHT_UNIFORMS } from './glsl';
import type { SharedUniforms } from './types';

export interface WaterOptions {
  shared: SharedUniforms;
  /** Reflection render-target size as a fraction of the canvas (see TierSettings). */
  reflectionScale: number;
  sunDirection: Vector3;
  moonDirection: Vector3;
  size?: number;
}

export interface Water {
  mesh: Reflector;
  /** Match the reflection target to the canvas size. */
  setSize(width: number, height: number, reflectionScale: number): void;
  dispose(): void;
}

const vertexShader = /* glsl */ `
uniform mat4 textureMatrix;
varying vec4 vReflectUv;
varying vec3 vWorld;
void main() {
  vReflectUv = textureMatrix * vec4( position, 1.0 );
  vec4 world = modelMatrix * vec4( position, 1.0 );
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const fragmentShader = /* glsl */ `
${DAYNIGHT_UNIFORMS}
${DAYNIGHT_FUNCTIONS}
uniform sampler2D tDiffuse;
uniform vec3 color;
uniform vec3 uSunDir;
uniform vec3 uMoonDir;
uniform vec3 uSunColour;
uniform vec3 uMoonColour;
uniform vec3 uDeepDay;
uniform vec3 uDeepNight;
varying vec4 vReflectUv;
varying vec3 vWorld;

// Gradient noise with an analytic derivative, for ripple normals without a texture.
vec2 hash2( vec2 p ) {
  p = vec2( dot( p, vec2( 127.1, 311.7 ) ), dot( p, vec2( 269.5, 183.3 ) ) );
  return -1.0 + 2.0 * fract( sin( p ) * 43758.5453123 );
}
vec3 noised( vec2 p ) {
  vec2 i = floor( p ), f = fract( p );
  vec2 u = f * f * f * ( f * ( f * 6.0 - 15.0 ) + 10.0 );
  vec2 du = 30.0 * f * f * ( f * ( f - 2.0 ) + 1.0 );
  vec2 ga = hash2( i ), gb = hash2( i + vec2( 1, 0 ) ), gc = hash2( i + vec2( 0, 1 ) ), gd = hash2( i + vec2( 1, 1 ) );
  float va = dot( ga, f ), vb = dot( gb, f - vec2( 1, 0 ) ), vc = dot( gc, f - vec2( 0, 1 ) ), vd = dot( gd, f - vec2( 1, 1 ) );
  return vec3( va + u.x * ( vb - va ) + u.y * ( vc - va ) + u.x * u.y * ( va - vb - vc + vd ),
    ga + u.x * ( gb - ga ) + u.y * ( gc - ga ) + u.x * u.y * ( ga - gb - gc + gd ) + du * ( u.yx * ( va - vb - vc + vd ) + vec2( vb, vc ) - va ) );
}

// A calm lake: a few slow octaves, with fine detail faded out with distance to avoid shimmer.
vec3 rippleNormal( vec2 p, float dist ) {
  vec2 slope = vec2( 0.0 );
  float amp = 0.12, freq = 0.35;
  vec2 drift = vec2( 0.035, 0.02 );
  for ( int i = 0; i < 5; i++ ) {
    float fade = 1.0 - smoothstep( 20.0, 220.0, dist * freq );
    slope += noised( p * freq + drift * uTime * ( 1.0 + float( i ) * 0.6 ) ).yz * amp * freq * fade;
    freq *= 2.1; amp *= 0.55;
    drift = vec2( -drift.y, drift.x ) * 1.3;
  }
  return normalize( vec3( -slope.x, 1.0, -slope.y ) );
}

void main() {
  vec3 toEye = cameraPosition - vWorld;
  float dist = length( toEye );
  vec3 V = toEye / dist;
  vec3 N = rippleNormal( vWorld.xz, dist );
  float n = nightFactor( gl_FragCoord.xy );

  // Distort the mirror image by the ripples, more vertically than sideways, so
  // bright lights stretch into long streaks as they do on real water.
  vec4 uv = vReflectUv;
  uv.xy += vec2( N.x * 0.35, N.z * 1.6 ) * uv.w * 0.06;
  vec3 reflection = texture2DProj( tDiffuse, uv ).rgb;

  float cosTheta = max( dot( N, V ), 0.0 );
  float fresnel = 0.04 + 0.96 * pow( 1.0 - cosTheta, 5.0 );
  fresnel = mix( 0.35, 1.0, fresnel ); // a still lake mirrors strongly even when looking down

  vec3 deep = mix( uDeepDay, uDeepNight, n );
  vec3 colour = mix( deep, reflection * color, fresnel );

  // Glints from the sun by day and the moon by night.
  vec3 R = reflect( -V, N );
  float sun = pow( max( dot( R, uSunDir ), 0.0 ), 600.0 ) * 40.0;
  float moon = pow( max( dot( R, uMoonDir ), 0.0 ), 900.0 ) * 6.0;
  colour += uSunColour * sun * ( 1.0 - n ) + uMoonColour * moon * n;

  gl_FragColor = vec4( colour, 1.0 );
}
`;

/** A large reflective lake at y = 0. */
export function createWater(options: WaterOptions): Water {
  const size = options.size ?? 4000;
  const { shared } = options;
  const mesh = new Reflector(new PlaneGeometry(size, size), {
    textureWidth: 512,
    textureHeight: 512,
    clipBias: 0.002,
    multisample: 0,
    color: 0xe8ddd5,
    shader: {
      name: 'LakeWater',
      uniforms: {
        color: { value: null },
        tDiffuse: { value: null },
        textureMatrix: { value: null },
      },
      vertexShader,
      fragmentShader,
    },
  });
  mesh.rotation.x = -Math.PI / 2;
  mesh.name = 'water';

  // The Reflector clones its uniforms, so attach the shared ones by reference afterwards.
  const material = mesh.material as unknown as { uniforms: Record<string, { value: unknown }> };
  Object.assign(material.uniforms, shared, {
    uSunDir: { value: options.sunDirection },
    uMoonDir: { value: options.moonDirection },
    uSunColour: { value: new Color(1.0, 0.72, 0.42) },
    uMoonColour: { value: new Color(0.75, 0.8, 1.0) },
    uDeepDay: { value: new Color(0.16, 0.11, 0.12) },
    uDeepNight: { value: new Color(0.012, 0.008, 0.016) },
  });

  // Materials work out the seam from gl_FragCoord / uResolution, so while the
  // mirror view renders into its smaller target, uResolution must describe that target.
  const target = mesh.getRenderTarget();
  const saved = shared.uResolution.value.clone();
  const renderMirror = mesh.onBeforeRender;
  mesh.onBeforeRender = function (this: Reflector, renderer: WebGLRenderer, scene: Scene, camera: Camera, ...rest: unknown[]) {
    saved.copy(shared.uResolution.value);
    shared.uResolution.value.set(target.width, target.height);
    (renderMirror as (...a: unknown[]) => void).call(this, renderer, scene, camera, ...rest);
    shared.uResolution.value.copy(saved);
  } as typeof mesh.onBeforeRender;

  return {
    mesh,
    setSize(width, height, reflectionScale) {
      target.setSize(Math.max(64, Math.round(width * reflectionScale)), Math.max(64, Math.round(height * reflectionScale)));
    },
    dispose() {
      mesh.dispose();
    },
  };
}
