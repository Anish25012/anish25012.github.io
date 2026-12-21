// Reads whether WebGL2 works here and which GPU draws it, off the main thread (see
// gpuprobe.ts). Same context attributes as the old throwaway probe: the browser's default
// GPU choice.
let result = { webgl2: false, renderer: '' };
try {
  const gl = new OffscreenCanvas(1, 1).getContext('webgl2');
  if (gl) {
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    const name = gl.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
    result = { webgl2: true, renderer: typeof name === 'string' ? name : '' };
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
} catch {
  // No WebGL2 in workers here: the answer stays "none", and gpuprobe.ts can't tell that
  // apart from no WebGL2 at all, so it only trusts a "yes" (see there).
}
// (Typed by hand: the webworker lib would change the whole project's DOM types.)
(self as unknown as { postMessage(message: unknown): void }).postMessage(result);

export {};
