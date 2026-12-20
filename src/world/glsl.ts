import { type IUniform, Vector4 } from 'three';

/** Up to this many text areas where petals and fireflies must not show. */
export const MAX_TEXT_RECTS = 8;

export interface TextMaskUniforms {
  [name: string]: IUniform;
  uTextRects: IUniform<Vector4[]>;
  uTextCount: IUniform<number>;
}

export function createTextMask(): TextMaskUniforms {
  return {
    uTextRects: { value: Array.from({ length: MAX_TEXT_RECTS }, () => new Vector4()) },
    uTextCount: { value: 0 },
  };
}

/**
 * textCover(fragCoord): 1 over the text areas, falling to 0 over 48 pixels round them.
 * Rects are (x0, y0, x1, y1) in drawing-buffer pixels, origin bottom left.
 */
export const TEXT_MASK = /* glsl */ `
uniform vec4 uTextRects[${MAX_TEXT_RECTS}];
uniform int uTextCount;
float textCover(vec2 p) {
  float c = 0.0;
  for (int i = 0; i < ${MAX_TEXT_RECTS}; i++) {
    if (i >= uTextCount) break;
    vec4 r = uTextRects[i];
    vec2 d = max(r.xy - p, p - r.zw);
    c = max(c, 1.0 - smoothstep(0.0, 48.0, max(d.x, d.y)));
  }
  return c;
}
`;
