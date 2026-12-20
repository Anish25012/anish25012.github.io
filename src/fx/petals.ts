const CAP = 10;

export function petalSlot(expires: readonly number[], now: number): number {
  const free = expires.findIndex((end) => end <= now);
  if (free !== -1) return free;
  return expires.length < CAP ? expires.length : -1;
}

export function canShedPetal(last: number, now: number): boolean {
  return now - last >= 180;
}

function drift(x: number, y: number): Keyframe[] {
  const wind = (Math.random() - 0.5) * 150;
  const fall = 85 + Math.random() * 65;
  const turn = Math.random() * 180;
  const size = 0.7 + Math.random() * 0.3;
  const frame = (dx: number, dy: number, angle: number, opacity: number) => ({
    transform: `translate3d(${x + dx}px, ${y + dy}px, 0) rotate(${turn + angle}deg) scale(${size})`,
    opacity,
  });
  return [
    frame(0, 0, 0, 0),
    frame(wind * 0.3, 5, 24, 0.95),
    frame(wind * 0.6 + 12, fall * 0.42, 85, 0.8),
    frame(wind * 0.75 - 6, fall * 0.72, 140, 0.45),
    frame(wind, fall, 190, 0),
  ];
}

export function createPetals(doc: Document) {
  const layer = doc.createElement('div');
  layer.className = 'fx-petals';
  layer.setAttribute('aria-hidden', 'true');
  const expires: number[] = [];
  const animations: Animation[] = [];
  let last = -Infinity;

  function release(x: number, y: number, now: number, burst: boolean) {
    if (!layer.animate || (!burst && !canShedPetal(last, now))) return;
    if (!layer.isConnected) doc.body.append(layer);
    for (let i = 0; i < (burst ? 4 : 1); i++) {
      const slot = petalSlot(expires, now);
      if (slot === -1) break;
      if (!layer.children[slot]) layer.append(doc.createElement('span'));
      const duration = 1600 + Math.random() * 800;
      const delay = i * 60;
      animations[slot]?.cancel();
      animations[slot] = layer.children[slot].animate(drift(x - 5, y - 6), { duration, delay });
      expires[slot] = now + delay + duration;
      last = now;
    }
  }

  return {
    release,
    clear() {
      for (const animation of animations) animation.cancel();
      animations.length = expires.length = 0;
      last = -Infinity;
      layer.remove();
    },
  };
}
