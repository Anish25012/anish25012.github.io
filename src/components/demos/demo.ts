import { playerTimeline } from './player';

// Cues use seconds from the start of the loop, including the final hold.
export function playDemo(root: HTMLElement, panel: Element) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const player = root.querySelector<HTMLElement>('[data-player]');
  const playback = player && playerTimeline(player);
  const cues = Array.from(root.querySelectorAll<HTMLElement>('[data-from], [data-until]'), el => ({
    el,
    start: Number(el.dataset.from ?? -1),
    end: Number(el.dataset.until ?? Infinity),
    previous: -1,
  }));
  const press = root.querySelector<HTMLElement>('[data-press]');
  let elapsed = 0;
  let last: number | undefined;
  let frame = 0;

  function draw(time: number) {
    for (const cue of cues) {
      const opacity = Math.max(0, Math.min(1, (time - cue.start) * 4, (cue.end - time) * 6));
      if (cue.previous === opacity) continue;
      cue.previous = opacity;
      cue.el.style.opacity = String(opacity);
      cue.el.style.transform = opacity === 1 ? '' : `translateY(${(1 - opacity) * 6}px)`;
    }
    if (press) {
      const depth = Math.max(0, 1 - Math.abs(time - 4.25) / 0.2);
      press.style.transform = depth ? `scale(${1 - depth * 0.07})` : '';
    }
    playback?.(time);
  }

  function tick(now: number) {
    elapsed = (elapsed + (now - (last ?? now))) % 15000;
    last = now;
    draw(Math.min(14, elapsed / 1000));
    frame = requestAnimationFrame(tick);
  }

  function sync() {
    cancelAnimationFrame(frame);
    last = undefined;
    if (!panel.hasAttribute('data-active') || reduced.matches) {
      elapsed = 0;
      draw(0);
      if (reduced.matches) {
        for (const cue of cues) {
          cue.el.style.opacity = '';
          cue.el.style.transform = '';
          cue.previous = -1;
        }
        playback?.(7);
      }
    } else if (!document.hidden) {
      frame = requestAnimationFrame(tick);
    }
  }

  const observer = new MutationObserver(sync);
  observer.observe(panel, { attributeFilter: ['data-active'] });
  document.addEventListener('visibilitychange', sync);
  reduced.addEventListener('change', sync);
  sync();

  return () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
    document.removeEventListener('visibilitychange', sync);
    reduced.removeEventListener('change', sync);
  };
}
