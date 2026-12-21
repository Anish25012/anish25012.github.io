import { DataTexture } from 'three';
import { expect, it } from 'vitest';
import { prepareHdr } from './hdr';

it('reverses HDR rows exactly once without changing channel bits', () => {
  const data = new Uint16Array([1, 2, 3, 65535, 5, 6, 7, 8, 9, 10, 11, 12]);
  const texture = new DataTexture(data, 1, 3);
  texture.flipY = true;
  expect(prepareHdr(texture).flipY).toBe(false);
  prepareHdr(texture);
  expect([...data]).toEqual([9, 10, 11, 12, 5, 6, 7, 8, 1, 2, 3, 65535]);
});
