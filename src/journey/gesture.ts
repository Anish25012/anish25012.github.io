/**
 * Turns wheel events into whole moves: one trackpad swipe or one burst of mouse-wheel
 * notches is one move to the next stop, however long its inertia tail runs on.
 *
 * A gesture starts after a quiet gap, or when the deltas grow again sharply
 * (a fresh push during the previous swipe's inertia, which only ever decays).
 * It moves once, when its deltas add up past a small threshold, and then the
 * rest of it is ignored.
 */

export interface WheelGestureOptions {
  /** Pixels of wheel delta that make a move. */
  threshold?: number;
  /** A gap with no wheel events this long (ms) ends a gesture. */
  quiet?: number;
  /** A delta this many times the previous one (and at least `rise` px) starts a new gesture. */
  surge?: number;
  rise?: number;
}

export interface WheelGesture {
  /** Feed one wheel event's vertical delta (px) and time (ms). Returns 1 (next), -1 (back) or 0. */
  feed(deltaY: number, time: number): -1 | 0 | 1;
  /** Forget the current gesture (e.g. after a move made another way). */
  reset(): void;
}

export function createWheelGesture(options: WheelGestureOptions = {}): WheelGesture {
  const { threshold = 24, quiet = 220, surge = 1.8, rise = 24 } = options;
  let lastTime = -Infinity;
  let lastMag = 0;
  let sum = 0;
  let used = false;

  return {
    feed(deltaY, time) {
      if (!Number.isFinite(deltaY) || deltaY === 0) return 0;
      const mag = Math.abs(deltaY);
      const gap = time - lastTime;
      // A pause alone doesn't end a gesture while its deltas are still dying away (inertia,
      // or a busy frame delaying events): only a long pause does, or a delta that holds up.
      const fresh = gap > quiet * 3
        || (gap > quiet && mag >= lastMag * 0.9)
        || (used && mag >= rise && mag > lastMag * surge)
        || (sum !== 0 && Math.sign(deltaY) !== Math.sign(sum) && mag >= rise);
      if (fresh) {
        used = false;
        sum = 0;
      }
      lastTime = time;
      lastMag = mag;
      if (used) return 0;
      sum += deltaY;
      if (Math.abs(sum) < threshold) return 0;
      used = true;
      return sum > 0 ? 1 : -1;
    },
    reset() {
      lastTime = -Infinity;
      lastMag = 0;
      sum = 0;
      used = false;
    },
  };
}

/** A vertical swipe (touch): returns 1 (swipe up: next), -1 (down: back) or 0. */
export function swipeDirection(dx: number, dy: number, ms: number): -1 | 0 | 1 {
  if (ms > 900 || Math.abs(dy) < 48 || Math.abs(dy) < Math.abs(dx) * 1.3) return 0;
  return dy < 0 ? 1 : -1;
}
