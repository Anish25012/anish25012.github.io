import {
  Box3,
  DoubleSide,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  ShaderMaterial,
  Vector3,
} from 'three';
import { describe, expect, it, vi } from 'vitest';
import { createPetals } from './petals';
import { createSharedUniforms } from './uniforms';

const count = 32;
const bounds = new Box3(new Vector3(-4, 1, -8), new Vector3(3, 6, -2));
const instanceAttributes = [
  'aStart', 'aPhase', 'aSpeed', 'aTumbleAxis', 'aTumbleSpeed', 'aVariation', 'aGlow',
];

function setup(seed?: number) {
  const uniforms = createSharedUniforms();
  const petals = createPetals({ count, bounds, uniforms, seed });
  const { object } = petals;
  const material = object.material as ShaderMaterial;
  return { petals, object, geometry: object.geometry, material, uniforms };
}

describe('createPetals', () => {
  it('allocates one uncullable mesh with an identity matrix and attributes for every petal', () => {
    const { object, geometry } = setup();
    expect(object).toBeInstanceOf(InstancedMesh);
    expect(object.frustumCulled).toBe(false);
    expect(object.count).toBe(count);
    expect(object.instanceMatrix.count).toBe(count);
    for (const name of instanceAttributes) {
      const attribute = geometry.getAttribute(name);
      expect(attribute).toBeInstanceOf(InstancedBufferAttribute);
      expect(attribute.count).toBe(count);
    }

    const matrix = new Matrix4();
    const identity = new Matrix4();
    for (let i = 0; i < count; i++) {
      object.getMatrixAt(i, matrix);
      expect(matrix).toEqual(identity);
    }
  });

  it('reproduces every instance attribute from the seed', () => {
    const first = setup().geometry;
    const same = setup(1).geometry;
    const other = setup(2).geometry;
    for (const name of instanceAttributes) {
      const values = first.getAttribute(name).array;
      expect(same.getAttribute(name).array).toEqual(values);
      expect(other.getAttribute(name).array).not.toEqual(values);
    }
  });

  it('starts within the volume with unit tumble axes and bounded variations', () => {
    const { geometry } = setup();
    const attributes = geometry.attributes;
    const vector = new Vector3();
    for (let i = 0; i < count; i++) {
      expect(bounds.containsPoint(vector.fromBufferAttribute(attributes.aStart, i))).toBe(true);
      expect(vector.fromBufferAttribute(attributes.aTumbleAxis, i).length()).toBeCloseTo(1, 6);
      expect(attributes.aSpeed.getX(i)).toBeGreaterThanOrEqual(0.6);
      expect(attributes.aSpeed.getX(i)).toBeLessThanOrEqual(1.4);
      expect(attributes.aVariation.getX(i)).toBeGreaterThanOrEqual(0);
      expect(attributes.aVariation.getX(i)).toBeLessThanOrEqual(1);
      expect(attributes.aGlow.getX(i)).toBeGreaterThanOrEqual(0.4);
      expect(attributes.aGlow.getX(i)).toBeLessThanOrEqual(1);
    }
  });

  it('clamps the visible count without replacing the instance data', () => {
    const { petals, object, geometry } = setup();
    const starts = geometry.getAttribute('aStart').array;
    petals.setCount(-1);
    expect(object.count).toBe(0);
    petals.setCount(7);
    expect(object.count).toBe(7);
    petals.setCount(count + 1);
    expect(object.count).toBe(count);
    expect(object.geometry.getAttribute('aStart').array).toBe(starts);
  });

  it('resumes without catching up on frozen time and ignores negative deltas', () => {
    const { petals, material, uniforms } = setup();
    const time = material.uniforms.uPetalTime;
    petals.update(1);
    expect(time.value).toBe(1);
    petals.setFrozen(true);
    petals.update(5);
    expect(time.value).toBe(1);
    petals.setFrozen(false);
    petals.update(5.5);
    expect(time.value).toBe(1.5);
    petals.update(4);
    expect(time.value).toBe(1.5);
    expect(uniforms.uTime.value).toBe(0);
  });

  it('shares the scene uniforms by reference', () => {
    const { material, uniforms } = setup();
    for (const name of ['uSeam', 'uSeamWidth', 'uResolution', 'uTime']) {
      expect(material.uniforms[name]).toBe(uniforms[name]);
    }
  });

  it('draws both sides of one cupped petal with depth and HDR preserved', () => {
    const { geometry, material } = setup();
    const triangles = geometry.getIndex()!.count / 3;
    expect(triangles).toBeGreaterThanOrEqual(20);
    expect(triangles).toBeLessThanOrEqual(60);
    expect(geometry.attributes.normal.count).toBe(geometry.attributes.position.count);
    geometry.computeBoundingBox();
    const extent = geometry.boundingBox!.getSize(new Vector3());
    expect(extent.y).toBeCloseTo(0.06);
    expect(extent.z).toBeGreaterThan(0);
    expect(material).toBeInstanceOf(ShaderMaterial);
    expect(material.side).toBe(DoubleSide);
    expect(material.transparent).toBe(false);
    expect(material.depthWrite).toBe(true);
    expect(material.toneMapped).toBe(false);
    expect(material.fog).toBe(false);
  });

  it('releases the instance buffers, geometry and material', () => {
    const { petals, object, geometry, material } = setup();
    const disposeMesh = vi.spyOn(object, 'dispose');
    const disposeGeometry = vi.spyOn(geometry, 'dispose');
    const disposeMaterial = vi.spyOn(material, 'dispose');
    petals.dispose();
    expect(disposeMesh).toHaveBeenCalledOnce();
    expect(disposeGeometry).toHaveBeenCalledOnce();
    expect(disposeMaterial).toHaveBeenCalledOnce();
  });
});
