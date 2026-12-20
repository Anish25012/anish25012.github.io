import {
  BackSide,
  Color,
  Mesh,
  type PerspectiveCamera,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  type Texture,
  Vector3,
  Vector4,
} from 'three';
import { DAYNIGHT_FUNCTIONS, DAYNIGHT_UNIFORMS } from './glsl';
import type { SharedUniforms } from './types';

/** What scripts/fetch-assets.mjs records about each cropped sky band (public/hero/sky/sky.json). */
export interface SkyCrop {
  exposure: number;
  /** Elevation of the sun or moon, in degrees. The crop is centred on it. */
  sunElevation: number;
  /** Crop width as a fraction of the full 360° panorama. */
  cropWidth: number;
  /** Elevation of the crop's top and bottom edges, in degrees. */
  top: number;
  bottom: number;
}

export interface SkyOptions {
  shared: SharedUniforms;
  day: { texture: Texture; crop: SkyCrop };
  night: { texture: Texture; crop: SkyCrop };
  /** Colour the sky fades to at the horizon, matching the fog. */
  hazeDay: Color;
  hazeNight: Color;
}

/**
 * Direction of the sun or moon in the scene. Each sky crop is centred on its light,
 * and the sky dome puts that centre straight ahead (-Z), so the light sits in the
 * valley the camera looks down.
 */
export function lightDirection(crop: SkyCrop, target = new Vector3()): Vector3 {
  const e = (crop.sunElevation * Math.PI) / 180;
  return target.set(0, Math.sin(e), -Math.cos(e)).normalize();
}

const vertexShader = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize( position );
  vec4 p = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
  gl_Position = p.xyww; // always at the far plane
}
`;

const fragmentShader = /* glsl */ `
${DAYNIGHT_UNIFORMS}
${DAYNIGHT_FUNCTIONS}
uniform sampler2D uDay;
uniform sampler2D uNight;
uniform vec4 uDayCrop;   // width (radians), top, bottom (radians), exposure
uniform vec4 uNightCrop;
uniform vec3 uDayGrade;
uniform vec3 uNightGrade;
uniform vec3 uHazeDay;
uniform vec3 uHazeNight;
varying vec3 vDir;

// The crops are stored with a Reinhard curve; undo it to get HDR back for bloom.
vec3 sampleCrop( sampler2D tex, vec4 crop, vec3 dir ) {
  float azimuth = atan( dir.x, - dir.z );
  float elevation = asin( clamp( dir.y, - 1.0, 1.0 ) );
  vec2 uv = vec2( 0.5 + azimuth / crop.x, ( elevation - crop.z ) / ( crop.y - crop.z ) );
  uv = clamp( uv, vec2( 0.001 ), vec2( 0.999 ) );
  vec3 c = texture2D( tex, uv ).rgb;
  // Undoing the curve stretches the image's 8-bit steps into visible rings round
  // the sun and moon; a little noise of under one step breaks them up.
  c += ( fract( sin( dot( gl_FragCoord.xy, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ) - 0.5 ) / 255.0;
  c = clamp( c, vec3( 0.0 ), vec3( 0.95 ) );
  return c / ( 1.0 - c ) / crop.w;
}

void main() {
  vec3 dir = normalize( vDir );
  float n = nightFactor( gl_FragCoord.xy );
  vec3 day = sampleCrop( uDay, uDayCrop, dir ) * uDayGrade;
  vec3 night = sampleCrop( uNight, uNightCrop, dir ) * uNightGrade;
  // Fade into haze near the horizon so the sky meets the fog without a line.
  float haze = 1.0 - smoothstep( 0.0, 0.16, dir.y );
  day = mix( day, uHazeDay, haze * 0.75 );
  night = mix( night, uHazeNight, haze * 0.65 );
  gl_FragColor = vec4( mix( day, night, n ), 1.0 );
}
`;

/** A camera-centred dome that is always drawn behind everything else. */
export function createSky(options: SkyOptions): Mesh {
  const toCrop = (c: SkyCrop) => new Vector4(
    c.cropWidth * Math.PI * 2,
    (c.top * Math.PI) / 180,
    (c.bottom * Math.PI) / 180,
    c.exposure,
  );
  for (const t of [options.day.texture, options.night.texture]) t.colorSpace = SRGBColorSpace;

  const material = new ShaderMaterial({
    uniforms: {
      ...options.shared,
      uDay: { value: options.day.texture },
      uNight: { value: options.night.texture },
      uDayCrop: { value: toCrop(options.day.crop) },
      uNightCrop: { value: toCrop(options.night.crop) },
      // Warm the dawn towards peach and amber, and pull the night towards plum.
      uDayGrade: { value: new Color(0.96, 0.72, 0.54) },
      uNightGrade: { value: new Color(0.16, 0.12, 0.22) },
      uHazeDay: { value: options.hazeDay },
      uHazeNight: { value: options.hazeNight },
    },
    vertexShader,
    fragmentShader,
    side: BackSide,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  });

  const sky = new Mesh(new SphereGeometry(1, 48, 24), material);
  sky.name = 'sky';
  sky.frustumCulled = false;
  sky.renderOrder = -1000;
  // Keep the dome centred on whichever camera is rendering (the water's mirror camera too).
  sky.onBeforeRender = (_r, _s, camera) => {
    sky.position.copy(camera.position);
    sky.scale.setScalar((camera as PerspectiveCamera).far * 0.9);
    sky.updateMatrixWorld();
  };
  return sky;
}
