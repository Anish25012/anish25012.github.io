export function clock(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}

export function playerTimeline(player: HTMLElement) {
  const view = player.querySelector<HTMLElement>('[data-full]')!;
  const cover = player.querySelector<HTMLElement>('[data-cover]')!;
  const disc = player.querySelector<HTMLElement>('[data-disc]')!;
  const label = player.querySelector<HTMLElement>('[data-label]')!;
  const clocks = player.querySelectorAll('[data-elapsed]');
  const fills = player.querySelectorAll<HTMLElement>('[data-fill]');
  let position = -1;
  let previous = -1;

  return (time: number) => {
    if (previous === time) return;
    const seconds = 68 + Math.floor(time * 4) / 4;
    if (Math.floor(seconds) !== Math.floor(position)) {
      clocks.forEach(el => el.textContent = clock(seconds));
    }
    if (seconds !== position) {
      fills.forEach(el => el.style.transform = `scaleX(${seconds / 215})`);
      position = seconds;
    }

    const ease = (start: number, length: number) =>
      1 - (1 - Math.min(1, Math.max(0, (time - start) / length))) ** 3;
    if (time <= 6.6 || previous <= 6.6) {
      const open = ease(5, 0.65);
      view.style.opacity = String(open);
      view.style.transform = `translateY(${(1 - open) * 12}%)`;
      const shift = ease(5.45, 1.1) * 35;
      cover.style.transform = `translateX(-${shift}%)`;
      disc.style.transform = `translateX(${shift}%)`;
    }
    label.style.transform = `rotate(${time / 3.6}turn)`;
    previous = time;
  };
}
