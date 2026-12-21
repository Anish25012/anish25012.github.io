import type { WebGLRenderer, WebGLRenderTarget } from 'three';

// Three generates mipmaps on first bind, even before the first draw. Skip
// that empty chain but keep the filtered levels generated at frame end.
export function bindCutout(renderer: Pick<WebGLRenderer, 'setRenderTarget'>, target: WebGLRenderTarget): void {
  target.texture.generateMipmaps = false;
  try {
    renderer.setRenderTarget(target);
  } finally {
    target.texture.generateMipmaps = true;
  }
}
