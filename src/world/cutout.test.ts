import { WebGLRenderTarget } from 'three';
import { expect, it } from 'vitest';
import { bindCutout } from './cutout';

it('skips mipmaps during allocation and enables them for drawing', () => {
  const target = new WebGLRenderTarget(8, 8, { generateMipmaps: true });
  const renderer = { setRenderTarget: () => expect(target.texture.generateMipmaps).toBe(false) };
  bindCutout(renderer, target);
  expect(target.texture.generateMipmaps).toBe(true);
});
