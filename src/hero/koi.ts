import { Group, type Ray } from 'three';

/**
 * Easter egg: now and then a faint koi shadow glides under the lake's surface;
 * clicking or tapping it makes it splash and dart away.
 * Stub: implemented in its own task. Must stay cheap (one small mesh or sprite,
 * no new textures over a few KB) and show nothing with reduced motion.
 */
export interface Koi {
  group: Group;
  /** `seconds` is scene time (frozen with reduced motion). */
  update(seconds: number): void;
  /** True if the ray hits the koi while it is visible. */
  pick(ray: Ray): boolean;
  splash(seconds: number): void;
  dispose(): void;
}

export interface KoiOptions {
  /** The lake area it may swim in, in world metres (the same band as the floating lanterns). */
  xRange: [number, number];
  zRange: [number, number];
}

export function createKoi(_options: KoiOptions): Koi {
  const group = new Group();
  group.name = 'koi';
  return { group, update() {}, pick: () => false, splash() {}, dispose() {} };
}
