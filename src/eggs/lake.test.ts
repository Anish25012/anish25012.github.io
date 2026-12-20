import { afterEach, describe, expect, it, vi } from 'vitest';
import { InstancedMesh, Matrix4, Ray, Vector3 } from 'three';
import { createFloatingLanterns } from '../hero/lanterns';
import { createKoi } from '../hero/koi';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function centre(mesh: InstancedMesh, i = 0) {
  const matrix = new Matrix4();
  mesh.getMatrixAt(i, matrix);
  return new Vector3(0, 0.25, 0).applyMatrix4(matrix);
}

function towards(point: Vector3, distance = 10, offset = 0) {
  return new Ray(point.clone().add(new Vector3(offset, 0, distance)), new Vector3(0, 0, -1));
}

describe('floating paper', () => {
  it('grows the pick radius with distance and ignores misses and released shades', () => {
    const lake = createFloatingLanterns({ count: 1, xRange: [0, 0], zRange: [0, 0] });
    lake.update(10);
    const paper = lake.group.children[0] as InstancedMesh;
    const p = centre(paper);
    expect(lake.pick(towards(p, 10, 0.34))).toBe(0);
    expect(lake.pick(towards(p, 10, 0.4))).toBe(-1);
    expect(lake.pick(towards(p, 100, 1.1))).toBe(0);
    expect(lake.pick(towards(p, 100, 1.3))).toBe(-1);
    expect(lake.pick(towards(p, -10))).toBe(-1);
    lake.release(0, 10);
    expect(lake.pick(towards(p))).toBe(-1);
    lake.dispose();
  });

  it('lifts independent shades and returns each to the moving raft after a minute', () => {
    const lake = createFloatingLanterns({ count: 2, xRange: [-5, 5], zRange: [0, 5] });
    const [paper, rafts] = lake.group.children as InstancedMesh[];
    lake.release(0, 0);
    lake.release(1, 5);
    lake.update(12);
    expect(centre(paper).y).toBeGreaterThan(9);
    expect(centre(paper, 1).y).toBeGreaterThan(5);
    expect(centre(rafts).y).toBeLessThan(0.3);
    lake.update(60);
    expect(centre(paper)).toEqual(centre(rafts));
    expect(centre(paper, 1).y).toBeGreaterThan(9);
    lake.update(65);
    expect(centre(paper, 1)).toEqual(centre(rafts, 1));
    lake.dispose();
  });

  it('rises without sway even when scene time is frozen', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const clock = vi.spyOn(performance, 'now').mockReturnValue(0);
    const lake = createFloatingLanterns({ count: 1, xRange: [0, 0], zRange: [0, 0] });
    const [paper, raft] = lake.group.children as InstancedMesh[];
    lake.release(0, 0);
    clock.mockReturnValue(6000);
    lake.update(0);
    expect(centre(paper).x).toBe(centre(raft).x);
    expect(centre(paper).y).toBeGreaterThan(5);
    lake.dispose();
  });
});

describe('koi', () => {
  const lake = { xRange: [-8, 26], zRange: [-150, 10] } as const;
  function fish(random = 0.5) {
    vi.spyOn(Math, 'random').mockReturnValue(random);
    return createKoi({ xRange: [...lake.xRange], zRange: [...lake.zRange] });
  }

  it.each([0, 0.5, 0.999])('schedules crossings with random fraction %s', (r) => {
    const koi = fish(r);
    const first = 20 + 20 * r;
    const second = first + 30 + 30 * r;
    for (const time of [first, second]) {
      koi.update(time - 0.1);
      expect(koi.group.visible).toBe(false);
      koi.update(time);
      expect(koi.group.visible).toBe(true);
      koi.update(time + 8 + 4 * r - 0.1);
      expect(koi.group.visible).toBe(true);
      koi.update(time + 8 + 4 * r + 0.1);
      expect(koi.group.visible).toBe(false);
    }
    koi.dispose();
  });

  it('intersects the fish on the surface and splashes only once', () => {
    const koi = fish();
    koi.update(30);
    koi.update(35);
    const down = new Vector3(0, -1, 0);
    const above = koi.group.position.clone().add(new Vector3(0, 5, 0));
    expect(koi.pick(new Ray(above, down))).toBe(true);
    expect(koi.pick(new Ray(above, down.clone().negate()))).toBe(false);
    expect(koi.pick(new Ray(above.clone().add(new Vector3(0, 0, 2)), down))).toBe(false);
    koi.splash(35);
    expect(koi.pick(new Ray(above, down))).toBe(false);
    koi.update(35.5);
    expect(koi.group.visible).toBe(true);
    koi.update(36);
    expect(koi.group.visible).toBe(false);
    koi.dispose();
  });

  it('hides a crossing as soon as motion is reduced', () => {
    const motion = { matches: false };
    vi.stubGlobal('matchMedia', () => motion);
    const koi = fish();
    koi.update(30);
    motion.matches = true;
    koi.update(31);
    expect(koi.group.visible).toBe(false);
    koi.dispose();
  });
});
