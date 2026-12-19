/**
 * GLSL shared by every hero shader. Include it in a fragment shader that has
 * the SharedUniforms (see types.ts) declared, or declare them with
 * DAYNIGHT_UNIFORMS.
 */
export const DAYNIGHT_UNIFORMS = /* glsl */ `
uniform float uSeam;
uniform float uSeamWidth;
uniform vec2 uResolution;
uniform float uTime;
`;

export const DAYNIGHT_FUNCTIONS = /* glsl */ `
// 0 on the day side of the seam, 1 on the night side, soft in between.
float nightFactor(vec2 fragCoord) {
  float x = fragCoord.x / uResolution.x;
  return smoothstep(uSeam - uSeamWidth, uSeam + uSeamWidth, x);
}

// 1 on the seam itself, fading to 0 at its edges.
float seamGlow(vec2 fragCoord) {
  float x = fragCoord.x / uResolution.x;
  return 1.0 - smoothstep(0.0, uSeamWidth, abs(x - uSeam));
}
`;
