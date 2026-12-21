import { Camera, Scene, type WebGLRenderer } from 'three';
import { expect, it, vi } from 'vitest';
import { compileScene } from './warmup';

it.each([true, false])('selects shader compilation with parallel support %s', async (supported) => {
  const scene = new Scene();
  const camera = new Camera();
  const renderer = {
    extensions: { has: vi.fn(() => supported) },
    compile: vi.fn(),
    compileAsync: vi.fn().mockResolvedValue(scene),
  };
  await expect(compileScene(renderer as unknown as WebGLRenderer, scene, camera)).resolves.toBe(scene);
  expect(renderer.extensions.has).toHaveBeenCalledWith('KHR_parallel_shader_compile');
  expect(supported ? renderer.compileAsync : renderer.compile).toHaveBeenCalledWith(scene, camera);
  expect(supported ? renderer.compile : renderer.compileAsync).not.toHaveBeenCalled();
});
