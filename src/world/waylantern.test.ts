import {
  AdditiveBlending,
  Box3,
  type BufferGeometry,
  CanvasTexture,
  DoubleSide,
  Light,
  Mesh,
  MeshStandardMaterial,
  Sprite,
  Vector3,
} from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createWayLantern, type WayLanternOptions } from './waylantern';

function setup(options?: WayLanternOptions) {
  const lantern = createWayLantern(options);
  const part = (name: string) => lantern.group.getObjectByName(name)!;
  const flame = part('flame') as Mesh<BufferGeometry, MeshStandardMaterial>;
  const paper = part('paper-back') as Mesh<BufferGeometry, MeshStandardMaterial>;
  const glow = part('glow') as Sprite;
  return { ...lantern, part, flame, paper, glow };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('createWayLantern', () => {
  it.each([undefined, 2.4])('stands centred on the ground at height %s', (height) => {
    const { group } = setup({ height });
    const bounds = new Box3().setFromObject(group);
    expect(bounds.min.y).toBeCloseTo(0);
    expect(bounds.max.y).toBeCloseTo(height ?? 1.6);
    expect(bounds.min.x).toBeCloseTo(-bounds.max.x);
    expect(bounds.min.z).toBeCloseTo(-bounds.max.z);
  });

  it('uses a low-poly wooden frame and emissive paper without scene lights', () => {
    const { group, part, flame, paper, glow } = setup();
    const wood = (part('leg') as Mesh).material;
    expect(wood).toBeInstanceOf(MeshStandardMaterial);
    expect(group.getObjectsByProperty('name', 'leg')).toHaveLength(4);
    let triangles = 0;
    group.traverse((object) => {
      expect(object).not.toBeInstanceOf(Light);
      if (object instanceof Mesh && object.material === wood) {
        expect(object.castShadow).toBe(true);
        expect(object.receiveShadow).toBe(false);
      }
      if (object instanceof Mesh || object instanceof Sprite) {
        const geometry = object.geometry;
        triangles += (geometry.index?.count ?? geometry.getAttribute('position').count) / 3;
      }
    });
    expect(triangles).toBeLessThan(3000);
    expect(paper.material).toBeInstanceOf(MeshStandardMaterial);
    expect(paper.material.side).toBe(DoubleSide);
    expect(flame.castShadow).toBe(false);
    expect(glow).toBeInstanceOf(Sprite);
    expect(glow.castShadow).toBe(false);
    expect(glow.material).toMatchObject({ transparent: true, depthWrite: false, blending: AdditiveBlending });
  });

  it('clamps and eases the doors out towards +z as the lid rises', () => {
    const { part, setOpen } = setup();
    const left = part('door-left');
    const right = part('door-right');
    const lid = part('lid');
    const rest = lid.position.y;
    const angle = 70 * Math.PI / 180;
    for (const [amount, travel] of [[0, 0], [0.25, 0.15625], [1, 1], [2, 1], [-1, 0]]) {
      setOpen(amount);
      expect(left.rotation.y).toBeCloseTo(-angle * travel);
      expect(right.rotation.y).toBeCloseTo(angle * travel);
      expect(lid.position.y).toBeCloseTo(rest + 0.06 * travel, 5);
      for (const hinge of [left, right]) {
        const centre = hinge.getObjectByName('paper-front')!.getWorldPosition(new Vector3());
        expect(centre.z - hinge.position.z).toBeCloseTo(0.105 * Math.sin(angle * travel), 5);
      }
    }
  });

  it('clamps both inputs and lights the paper, flame and halo in proportion to opening', () => {
    const { setOpen, setNight, update, paper, flame, glow } = setup();
    function expectLight(light: number) {
      expect(flame.material.emissiveIntensity).toBeCloseTo(3 * light, 6);
      expect(glow.material.opacity).toBeCloseTo(0.9 * light, 6);
      expect(paper.material.emissiveIntensity).toBeCloseTo(1.2 * light, 6);
    }
    expectLight(0);
    setOpen(1);
    setNight(-1);
    expectLight(0.35);
    setNight(0.5);
    setOpen(0.25);
    expectLight(0.25 * (0.35 + 0.65 * 0.5));
    setNight(2);
    setOpen(2);
    expectLight(1);
    setOpen(-1);
    update(3);
    expectLight(0);
  });

  it('keeps flicker within 8% of the light level and repeats it by scene time and seed', () => {
    function sample(seed: number, times: number[]) {
      const { setOpen, setNight, update, flame, glow } = setup({ seed });
      setNight(1);
      setOpen(0.5);
      return times.map((time) => {
        update(time);
        const intensity = flame.material.emissiveIntensity / 1.5;
        const opacity = glow.material.opacity / 0.45;
        expect(Math.abs(intensity - 1)).toBeLessThanOrEqual(0.08);
        expect(opacity).toBeCloseTo(intensity, 6);
        return intensity;
      });
    }
    const times = Array.from({ length: 120 }, (_, i) => i / 60);
    const values = sample(7, times);
    expect(Math.max(...values) - Math.min(...values)).toBeGreaterThan(0.1);
    expect(sample(7, [...times].reverse()).reverse()).toEqual(values);
    expect(sample(8, times)).not.toEqual(values);
  });

  it('keeps the flame lit without drawing a square if canvas is unavailable', () => {
    vi.stubGlobal('CanvasRenderingContext2D', class {});
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const { flame, glow, setOpen, dispose } = setup();
    setOpen(1);
    expect(flame.visible).toBe(true);
    expect(glow.material.map).toBeNull();
    expect(glow.visible).toBe(false);
    dispose();
  });

  it('disposes each owned geometry, material and canvas texture once', () => {
    vi.stubGlobal('CanvasRenderingContext2D', class {});
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      createRadialGradient: () => ({ addColorStop: vi.fn() }),
      fillRect: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    const { group, glow, setOpen, dispose } = setup();
    setOpen(1);
    expect(glow.visible).toBe(true);
    const texture = glow.material.map!;
    expect(texture).toBeInstanceOf(CanvasTexture);
    expect(texture.image).toMatchObject({ width: 64, height: 64 });
    const resources = new Set<{ dispose(): void }>([texture]);
    group.traverse((object) => {
      // Three shares the sprite quad across the entire scene.
      if (object instanceof Mesh) resources.add(object.geometry);
      if (object instanceof Mesh || object instanceof Sprite) resources.add(object.material);
    });
    const spies = Array.from(resources, (resource) => vi.spyOn(resource, 'dispose'));
    dispose();
    for (const spy of spies) expect(spy).toHaveBeenCalledTimes(1);
  });
});
