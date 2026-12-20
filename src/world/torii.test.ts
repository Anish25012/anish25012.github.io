// @vitest-environment jsdom
import {
  Box3,
  Group,
  Light,
  Mesh,
  MeshStandardMaterial,
  Texture,
} from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createEmaRack, createTorii, type Prop3D } from './torii';

const props: Prop3D[] = [];

function setup<T extends Prop3D>(prop: T) {
  props.push(prop);
  return prop;
}

afterEach(() => {
  for (const prop of props) prop.dispose();
  props.length = 0;
  vi.restoreAllMocks();
});

function meshes(group: Group) {
  const result: Mesh[] = [];
  group.traverse((object) => {
    if (object instanceof Mesh) result.push(object);
  });
  return result;
}

describe('myōjin torii', () => {
  it('stands on the ground with two inward leaning pillars and a blank front plaque', () => {
    const { group, span } = setup(createTorii());
    const bounds = new Box3().setFromObject(group);
    expect(span).toBe(5);
    expect(bounds.min.y).toBeCloseTo(0);
    expect(bounds.max.y).toBeCloseTo(6.25);
    expect(bounds.min.x).toBeCloseTo(-bounds.max.x);
    const pillars = group.getObjectsByProperty('name', 'pillar');
    expect(pillars).toHaveLength(2);
    for (const pillar of pillars) {
      expect(pillar.position.x * pillar.rotation.z).toBeGreaterThan(0);
      expect(pillar.castShadow).toBe(true);
    }
    const feet = group.getObjectsByProperty('name', 'footing');
    expect(Math.abs(feet[1].position.x - feet[0].position.x)).toBeCloseTo(span);
    for (const name of ['kamaki', 'kasagi', 'shimaki', 'nuki', 'gakuzuka', 'shide']) {
      expect(group.getObjectByName(name)).toBeInstanceOf(Mesh);
    }
    expect(group.getObjectByName('gaku')!.position.z).toBeGreaterThan(0);
  });

  it('sweeps both tips of the black lintel upwards', () => {
    const { group } = setup(createTorii());
    const lintel = group.getObjectByName('kasagi') as Mesh;
    const vertices = lintel.geometry.getAttribute('position');
    const top = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < vertices.count; i++) {
      const x = vertices.getX(i);
      const region = x < -3 ? 0 : x > 3 ? 2 : 1;
      top[region] = Math.max(top[region], vertices.getY(i));
    }
    expect(top[0]).toBeCloseTo(top[2]);
    expect(top[0]).toBeGreaterThan(top[1] + 0.1);
  });
});

describe('ema rack', () => {
  it('leaves the central 70% of the rail free even as the end plaques swing', () => {
    const { group, update } = setup(createEmaRack());
    const bounds = new Box3().setFromObject(group);
    expect(bounds.min.y).toBeCloseTo(0);
    expect(bounds.max.x).toBeCloseTo(1.6);
    expect(bounds.min.x).toBeCloseTo(-1.6);
    const rail = group.getObjectByName('rail')!;
    expect(rail).toBeInstanceOf(Mesh);
    expect(rail.castShadow).toBe(true);
    const area = group.getObjectByName('hang-area')!;
    expect(area.position.x).toBeCloseTo(0);
    const railBounds = new Box3().setFromObject(rail);
    const sillBounds = new Box3().setFromObject(group.getObjectByName('sill')!);
    expect(area.position.y).toBeCloseTo((railBounds.min.y + sillBounds.max.y) / 2);
    expect(area.position.z).toBeGreaterThan(0);
    const clear = railBounds.max.x * 0.7;
    const plaques = group.getObjectsByProperty('name', 'ema');
    expect(plaques.length).toBeGreaterThanOrEqual(4);
    expect(plaques.length).toBeLessThanOrEqual(6);
    const cords = group.getObjectsByProperty('name', 'cord');
    expect(cords).toHaveLength(plaques.length);
    for (const time of [0, 0.7, 1.2, 2.5, 4]) {
      update(time);
      group.updateMatrixWorld();
      for (const piece of [...plaques, ...cords]) {
        const box = new Box3().setFromObject(piece);
        expect(box.max.x < -clear || box.min.x > clear).toBe(true);
      }
    }
  });
});

describe.each([
  { name: 'torii', make: () => createTorii(), larger: () => createTorii({ span: 7.5 }), limit: 6000, moving: 'shimenawa' },
  { name: 'ema rack', make: () => createEmaRack(), larger: () => createEmaRack({ width: 4.8 }), limit: 3000, moving: 'ema' },
])('$name', ({ make, larger, limit, moving }) => {
  it('scales the whole prop uniformly about the ground origin', () => {
    const normal = new Box3().setFromObject(setup(make()).group);
    const scaled = new Box3().setFromObject(setup(larger()).group);
    for (const corner of ['min', 'max'] as const) {
      expect(scaled[corner].distanceTo(normal[corner].multiplyScalar(1.5))).toBeLessThan(1e-5);
    }
  });

  it('stays within budget without lights or a canvas context', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const { group } = setup(make());
    let triangles = 0;
    group.traverse((object) => {
      expect(object).not.toBeInstanceOf(Light);
      if (!(object instanceof Mesh)) return;
      expect(object.material).toBeInstanceOf(MeshStandardMaterial);
      const { geometry } = object;
      triangles += (geometry.index?.count ?? geometry.getAttribute('position').count) / 3;
    });
    expect(triangles).toBeLessThan(limit);
  });

  it('clamps the night sheen and restores the original finish without drift', () => {
    const { group, setNight } = setup(make());
    const materials = meshes(group).map((mesh) => mesh.material as MeshStandardMaterial);
    function sample(amount: number) {
      setNight(amount);
      return materials.map((material) => material.roughness);
    }
    const day = sample(0);
    const night = sample(1);
    expect(night).not.toEqual(day);
    expect(sample(3)).toEqual(night);
    expect(sample(-2)).toEqual(day);
    expect(sample(1)).toEqual(night);
  });

  it('swings by scene time with finite transforms and holds still at a fixed time', () => {
    const { group, update } = setup(make());
    const parts = group.getObjectsByProperty('name', moving);
    expect(parts.length).toBeGreaterThan(0);
    function sample(time: number) {
      update(time);
      group.updateMatrixWorld();
      group.traverse((object) => expect(object.matrixWorld.elements.every(Number.isFinite)).toBe(true));
      return parts.map((part) => part.matrixWorld.clone());
    }
    const start = sample(0);
    const later = sample(1);
    for (let i = 0; i < parts.length; i++) expect(later[i]).not.toEqual(start[i]);
    sample(1e6);
    expect(sample(1)).toEqual(later);
  });

  it('detaches and disposes each shared resource once', () => {
    const { group, dispose } = make();
    const parent = new Group();
    parent.add(group);
    const resources = new Set<{ dispose(): void }>();
    for (const mesh of meshes(group)) {
      resources.add(mesh.geometry);
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const material of materials) {
        resources.add(material);
        for (const value of Object.values(material)) {
          if (value instanceof Texture) resources.add(value);
        }
      }
    }
    const spies = Array.from(resources, (resource) => vi.spyOn(resource, 'dispose'));
    dispose();
    expect(group.parent).toBeNull();
    for (const spy of spies) expect(spy).toHaveBeenCalledTimes(1);
  });
});
