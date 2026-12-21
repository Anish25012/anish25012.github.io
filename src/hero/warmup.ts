import { Camera, Scene, type Object3D, type WebGLRenderer, type WebGLRenderTarget } from 'three';
import type { EffectComposer } from 'postprocessing';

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
 *   draw a scene of their own.
 *
 * This compiles all of them in one go, with KHR_parallel_shader_compile where the
 * browser has it, and resolves once they are linked. The first real frame then only
 * draws.
 */
export function compileFrame(renderer: WebGLRenderer, composer: EffectComposer, scene: Object3D, camera: Camera): Promise<unknown> {
  const passes = collectPasses(composer);
  const previous = renderer.getRenderTarget();
  const waits: Promise<unknown>[] = [];
  const compile = (s: Object3D, c: Camera, target: WebGLRenderTarget | null) => {
    // compileAsync compiles synchronously (with the current target) and then waits.
    renderer.setRenderTarget(target);
    waits.push(renderer.compileAsync(s, c));
  };
  try {
    compile(scene, camera, composer.inputBuffer);
    for (const pass of passes) {
      const target = pass.renderToScreen ? null : composer.inputBuffer;
      if (pass.fullscreenMaterial && pass.scene) compile(pass.scene, pass.camera ?? FULLSCREEN, target);
      // A render pass inside an effect (god rays' light): its own scene and camera.
      else if (pass.scene && pass.camera && pass.scene !== scene) compile(pass.scene, pass.camera, target);
    }
  } finally {
    renderer.setRenderTarget(previous);
  }
  return Promise.all(waits);
}

const FULLSCREEN = new Camera();

interface PassLike {
  scene?: Scene;
  camera?: Camera;
  fullscreenMaterial?: unknown;
  renderToScreen?: boolean;
}

/** Every pass in the composer, and every pass held by its passes and their effects. */
function collectPasses(composer: EffectComposer): PassLike[] {
  const found: PassLike[] = [];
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
    }
  };
  visit(composer.passes, 0);
  return found;
}
