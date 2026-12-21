import { BufferAttribute, BufferGeometry, Camera, Mesh, Scene, type Material, type Object3D, type WebGLRenderer, type WebGLRenderTarget } from 'three';
import type { EffectComposer } from 'postprocessing';

// Three's compileAsync starts with compile, then requests the extension to
// poll for completion. Without it the request warns and only adds a timer.
export function compileScene(renderer: WebGLRenderer, scene: Object3D, camera: Camera): Promise<unknown> {
  if (renderer.extensions.has('KHR_parallel_shader_compile')) return renderer.compileAsync(scene, camera);
  renderer.compile(scene, camera);
  return Promise.resolve(scene);
}

/**
 * Compiles every shader a frame through `composer` will use, without blocking the page.
 *
 * `renderer.compileAsync(scene, camera)` alone is not enough, for two reasons:
 * - three.js builds a different variant of each material for drawing into a render
 *   target (linear output) than for drawing to the screen (sRGB output). The scene is
 *   drawn into the composer's buffer, so the variants compiled for the screen go unused
 *   and the real ones compile on the first frame, on the main thread.
 * - the post-processing passes, and the passes nested inside effects (bloom's blur,
 *   depth of field's bokeh, SMAA's edge and weight passes, god rays' light pass), each
 *   draw a scene of their own; and some attach their materials only while drawing
 *   (bloom's mipmap blur swaps its down- and upsampling materials in, god rays adds its
 *   light source), so those are compiled from the materials and meshes they hold.
 *
 * This compiles all of them in one go, with KHR_parallel_shader_compile where the
 * browser has it, and resolves once they are linked. The first real frame then only
 * draws.
 */
export function compileFrame(renderer: WebGLRenderer, composer: EffectComposer, scene: Object3D, camera: Camera): Promise<unknown> {
  const { passes, held } = collectPasses(composer);
  const previous = renderer.getRenderTarget();
  const waits: Promise<unknown>[] = [];
  const compile = (s: Object3D, c: Camera, target: WebGLRenderTarget | null) => {
    // compileAsync compiles synchronously (with the current target) and then waits.
    renderer.setRenderTarget(target);
    waits.push(compileScene(renderer, s, c));
  };
  try {
    compile(scene, camera, composer.inputBuffer);
    for (const pass of passes) {
      const target = pass.renderToScreen ? null : composer.inputBuffer;
      if (pass.fullscreenMaterial && pass.scene) compile(pass.scene, pass.camera ?? FULLSCREEN, target);
      // A render pass inside an effect (god rays' light): its own scene and camera.
      else if (pass.scene && pass.camera && pass.scene !== scene) compile(pass.scene, pass.camera, target);
    }
    // The held materials and meshes, each on a stand-in mesh (the originals stay put).
    if (held.length) {
      const stage = new Scene();
      for (const h of held) stage.add((h as Mesh).isMesh ? new Mesh((h as Mesh).geometry, (h as Mesh).material) : new Mesh(TRIANGLE, h as Material));
      compile(stage, FULLSCREEN, composer.inputBuffer);
    }
  } finally {
    renderer.setRenderTarget(previous);
  }
  return Promise.all(waits);
}

const FULLSCREEN = new Camera();
const TRIANGLE = new BufferGeometry()
  .setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))
  .setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));

interface PassLike {
  scene?: Scene;
  camera?: Camera;
  fullscreenMaterial?: unknown;
  renderToScreen?: boolean;
}

/**
 * Every pass in the composer, every pass held by its passes and their effects, and the
 * materials and meshes they hold besides the ones in their own scenes.
 */
function collectPasses(composer: EffectComposer): { passes: PassLike[]; held: (Material | Mesh)[] } {
  const found: PassLike[] = [];
  const held = new Set<Material | Mesh>();
  const inScenes = new Set<unknown>();
  const seen = new Set<object>();
  const isPass = (v: unknown): v is PassLike =>
    !!v && typeof v === 'object' && typeof (v as { render?: unknown }).render === 'function' && 'needsSwap' in (v as object);
  const isEffect = (v: unknown) =>
    !!v && typeof v === 'object' && typeof (v as { getFragmentShader?: unknown }).getFragmentShader === 'function';
  const visit = (v: unknown, depth: number) => {
    if (!v || typeof v !== 'object' || seen.has(v) || depth > 4) return;
    seen.add(v);
    if (Array.isArray(v)) { v.forEach((x) => visit(x, depth)); return; }
    if (isPass(v)) found.push(v);
    if (!isPass(v) && !isEffect(v)) return;
    for (const value of Object.values(v)) {
      if (Array.isArray(value) || isPass(value) || isEffect(value)) visit(value, depth + 1);
      else if (value && typeof value === 'object' && ((value as Material).isMaterial || (value as Mesh).isMesh)) held.add(value as Material | Mesh);
    }
  };
  visit(composer.passes, 0);
  // (Materials already on a pass's own fullscreen mesh are compiled with that scene.)
  for (const pass of found) pass.scene?.traverse((o) => { inScenes.add(o); inScenes.add((o as Mesh).material); });
  return { passes: found, held: [...held].filter((h) => !inScenes.has(h)) };
}
