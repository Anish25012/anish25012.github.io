import { Vector2, type IUniform } from 'three';
import { createSeamUniform, SEAM_WIDTH, type SharedUniforms } from './types';

/**
 * Builds the uniforms every hero shader shares. Pass in the seam uniform the page
 * already drives so both refer to the same object. Lives apart from types.ts
 * because it needs three at runtime, and the entry script must not.
 */
export function createSharedUniforms(seam: IUniform<number> = createSeamUniform()): SharedUniforms {
  return {
    uSeam: seam,
    uSeamWidth: { value: SEAM_WIDTH },
    uResolution: { value: new Vector2(1, 1) },
    uTime: { value: 0 },
  };
}
