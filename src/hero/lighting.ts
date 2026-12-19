import { Matrix3, type Material, type Texture, type WebGLProgramParametersWithUniforms } from 'three';
import { DAYNIGHT_FUNCTIONS, DAYNIGHT_UNIFORMS } from './glsl';
import type { SharedUniforms } from './types';

/**
 * One scene, two lighting states.
 *
 * Instead of rendering the scene twice, every lit material blends day and night
 * lighting per pixel, using nightFactor() from the seam. Day lighting is the sun
 * (directional light 0) and the dawn environment map; night lighting is the moon
 * (directional light 1), every point light (the lanterns) and the night environment
 * map. Moving the seam moves the blend, so the split costs nothing extra.
 */
export interface NightEnvironment {
  /** PMREM cube texture of the night sky. Must be the same size as the day one. */
  map: { value: Texture | null };
  intensity: { value: number };
  rotation: { value: Matrix3 };
}

export function createNightEnvironment(): NightEnvironment {
  return { map: { value: null }, intensity: { value: 1 }, rotation: { value: new Matrix3() } };
}

const NIGHT_IBL = /* glsl */ `
#if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_PMREM )
  uniform samplerCube envMapNight;
  uniform float envMapNightIntensity;
  uniform mat3 envMapNightRotation;

  vec3 getIBLIrradianceNight( const in vec3 normal ) {
    vec3 worldNormal = transformNormalByInverseViewMatrix( normal, viewMatrix );
    return PI * textureLod( envMapNight, envMapNightRotation * worldNormal, ENVMAP_MAX_LOD ).rgb * envMapNightIntensity;
  }

  vec3 getIBLRadianceNight( const in vec3 viewDir, const in vec3 normal, const in float roughness ) {
    vec3 reflectVec = normalize( mix( reflect( - viewDir, normal ), normal, pow4( roughness ) ) );
    reflectVec = transformDirectionByInverseViewMatrix( reflectVec, viewMatrix );
    return textureLod( envMapNight, envMapNightRotation * reflectVec, roughnessToMip( roughness ) ).rgb * envMapNightIntensity;
  }
#endif
`;

/** Replaces `find` once, and fails loudly if a Three.js upgrade has moved it. */
function patch(source: string, find: string, replace: string): string {
  if (!source.includes(find)) throw new Error(`Day/night lighting patch is out of date: "${find}" not found`);
  return source.replace(find, replace);
}

/**
 * Makes a built-in lit material (Standard or Physical) respond to the seam.
 * Call once per material, before its first render.
 *
 * @param emissiveNight  When true, the material's emissive only shows on the
 *   night side (for lantern paper and glass).
 */
export function applyDayNight(
  material: Material,
  shared: SharedUniforms,
  night: NightEnvironment,
  { emissiveNight = false } = {},
): void {
  const previous = material.onBeforeCompile;
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer) => {
    previous.call(material, shader, renderer);
    Object.assign(shader.uniforms, shared, {
      envMapNight: night.map,
      envMapNightIntensity: night.intensity,
      envMapNightRotation: night.rotation,
    });

    let fs = shader.fragmentShader;
    fs = patch(fs, '#include <envmap_physical_pars_fragment>',
      `#include <envmap_physical_pars_fragment>\n${NIGHT_IBL}\n${DAYNIGHT_UNIFORMS}\n${DAYNIGHT_FUNCTIONS}`);
    // Compute the blend once, before emissive and lighting use it.
    fs = patch(fs, '#include <emissivemap_fragment>',
      `float dnN = nightFactor( gl_FragCoord.xy );\n#include <emissivemap_fragment>${emissiveNight ? '\ntotalEmissiveRadiance *= dnN;' : ''}`);
    // Edit inside the light loops by inlining our edited copies of those chunks.
    fs = patch(fs, '#include <lights_fragment_begin>', LIGHTS_BEGIN);
    fs = patch(fs, '#include <lights_fragment_maps>', LIGHTS_MAPS);
    shader.fragmentShader = fs;
  };
  // Every patched material compiles to the same program as its unpatched twin
  // unless the cache key differs.
  const key = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => `${key()}|daynight${emissiveNight ? '-emissive' : ''}`;
  material.needsUpdate = true;
}

let LIGHTS_BEGIN = '';
let LIGHTS_MAPS = '';

/**
 * Builds the edited light-loop chunks from the installed Three.js chunks, so the
 * rest of each chunk stays exactly as Three.js wrote it. Call once at start-up.
 */
export function prepareDayNightChunks(chunks: Record<string, string>): void {
  let begin = chunks.lights_fragment_begin;
  // Lantern point lights only exist at night.
  begin = patch(begin, 'getPointLightInfo( pointLight, geometryPosition, directLight );',
    'getPointLightInfo( pointLight, geometryPosition, directLight );\n\t\tdirectLight.color *= dnN;');
  // Directional light 0 is the sun (day); 1 is the moon (night).
  begin = patch(begin, 'getDirectionalLightInfo( directionalLight, directLight );',
    'getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= ( UNROLLED_LOOP_INDEX == 0 ) ? ( 1.0 - dnN ) : dnN;');
  LIGHTS_BEGIN = begin;

  let maps = chunks.lights_fragment_maps;
  maps = patch(maps, 'iblIrradiance += getIBLIrradiance( geometryNormal );',
    'iblIrradiance += mix( getIBLIrradiance( geometryNormal ), getIBLIrradianceNight( geometryNormal ), dnN );');
  maps = patch(maps, 'vec3 iblRadiance = getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );',
    'vec3 iblRadiance = mix( getIBLRadiance( geometryViewDir, geometryNormal, material.roughness ), getIBLRadianceNight( geometryViewDir, geometryNormal, material.roughness ), dnN );');
  LIGHTS_MAPS = maps;
}
