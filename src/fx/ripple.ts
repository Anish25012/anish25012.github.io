/** Distance and lift are in em, so the same wave fits both sizes of heading. */
export function rippleOffset(distance: number, lift = 0.06): number {
  if (distance >= 3) return 0;
  return -lift * Math.cos(distance * 1.8) * (1 - distance / 3) ** 2;
}

function tapOffset(distance: number, elapsed: number, lift: number): number {
  const phase = (elapsed - distance * 60) / 650;
  if (phase <= 0 || phase >= 1) return 0;
  return -lift * Math.sin(phase * 2 * Math.PI) * (1 - phase) ** 2 * Math.exp(-distance / 10);
}

interface Letter {
  copies: HTMLElement[];
  x: number;
  y: number;
  offset: number;
  moving: boolean;
}

function groupLetters(root: HTMLElement) {
  const groups = new Map<string, Letter>();
  for (const span of root.querySelectorAll<HTMLElement>('[data-fx-letter]')) {
    const index = span.dataset.fxIndex!;
    if (!groups.has(index)) groups.set(index, { copies: [], x: 0, y: 0, offset: 0, moving: false });
    groups.get(index)!.copies.push(span);
  }
  return [...groups.values()];
}

function move(letter: Letter, offset: number, moving = false) {
  if (offset === letter.offset && letter.moving === moving) return;
  const transform = offset ? `translateY(${offset}em) rotate(${offset * 16}deg)` : '';
  for (const span of letter.copies) {
    if (letter.moving !== moving) span.style.willChange = moving ? 'transform' : '';
    span.style.transform = transform;
  }
  letter.offset = offset;
  letter.moving = moving;
}

export function createRipple(root: HTMLElement) {
  const letters = groupLetters(root);
  const lift = root.dataset.fx === 'name' ? 0.06 : 0.04;
  let em = 1;
  let previous = 0;

  function measure(box: DOMRect) {
    if (!letters.length) return;
    em = parseFloat(root.ownerDocument.defaultView!.getComputedStyle(root).fontSize) || 16;
    for (const letter of letters) {
      const rect = letter.copies[0].getBoundingClientRect();
      letter.x = rect.left + rect.width / 2 - box.left;
      // A resize or quick re-entry can catch a letter mid-wave.
      letter.y = rect.top + rect.height / 2 - box.top - letter.offset * em;
    }
  }

  function nearest(x: number, y: number) {
    let closest: Letter | undefined;
    let best = Infinity;
    for (const letter of letters) {
      const distance = Math.hypot(letter.x - x, letter.y - y);
      if (distance >= best || !letter.copies[0].textContent?.trim()) continue;
      closest = letter;
      best = distance;
    }
    if (closest) return { x: closest.x, y: closest.y + closest.offset * em };
  }

  function update(now: number, x: number, y: number, hovering: boolean, tapStart?: number) {
    const dt = previous ? Math.min(50, now - previous) : 16;
    const ease = 1 - Math.exp(-dt / (hovering ? 75 : 110));
    let active = false;
    for (const letter of letters) {
      const distance = Math.hypot(x - letter.x, y - letter.y) / em;
      if (tapStart !== undefined && now - tapStart < distance * 60 + 650) {
        const offset = tapOffset(distance, now - tapStart, lift);
        move(letter, offset, offset !== 0);
        active = true;
        continue;
      }
      const target = hovering ? rippleOffset(distance, lift) : 0;
      const delta = target - letter.offset;
      if (Math.abs(delta) < 0.0002) {
        move(letter, target);
      } else {
        move(letter, letter.offset + delta * ease, true);
        active = true;
      }
    }
    previous = active ? now : 0;
    return active;
  }

  return {
    measure, nearest, update,
    reset() {
      for (const letter of letters) move(letter, 0);
      previous = 0;
    },
  };
}
