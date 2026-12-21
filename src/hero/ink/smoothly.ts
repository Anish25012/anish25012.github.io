/** Frames this close together count as smooth (ms): under 25 fps would be a stall. */
export const SMOOTH_GAP = 40;
/** Smooth frames in a row before the show may start. */
export const SMOOTH_RUN = 6;
/** The longest wait (ms): after this the show starts anyway. */
export const SMOOTH_MAX = 1500;

/**
 * Calls `ready` once frames are coming smoothly: SMOOTH_RUN gaps in a row under
 * SMOOTH_GAP ms, or after SMOOTH_MAX ms whatever happens. The ink's first frames
 * otherwise land while the GPU is still busy (its warm-up, the page painting the
 * stills), and the drop froze for 200-500 ms as it began to fall.
 * `keep` receives each pending frame handle, so the caller can cancel the wait.
 */
export function whenSmooth(
  nextFrame: (fn: () => void) => number,
  keep: (handle: number) => void,
  ready: () => void,
  now: () => number = () => performance.now(),
): void {
  const began = now();
  let last = -1;
  let run = 0;
  const step = () => {
    const t = now();
    if (last >= 0) run = t - last < SMOOTH_GAP ? run + 1 : 0;
    last = t;
    if (run >= SMOOTH_RUN || t - began >= SMOOTH_MAX) ready();
    else keep(nextFrame(step));
  };
  keep(nextFrame(step));
}
