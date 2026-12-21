import type { DataTexture } from 'three';

// HDRLoader asks WebGL to flip typed arrays, deprecated in Firefox. Swap
// whole rows instead, preserving the exact half-float bits and orientation.
export function prepareHdr(texture: DataTexture): DataTexture {
  if (!texture.flipY) return texture;
  const { data, height } = texture.image;
  if (!data) return texture;
  const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  const stride = bytes.length / height;
  const row = new Uint8Array(stride);
  for (let top = 0, bottom = bytes.length - stride; top < bottom; top += stride, bottom -= stride) {
    row.set(bytes.subarray(top, top + stride));
    bytes.copyWithin(top, bottom, bottom + stride);
    bytes.set(row, bottom);
  }
  texture.flipY = false;
  return texture;
}
