import type { TierSettings } from '../hero/quality';
import type { HeroScene } from '../hero/scene';
import { createWorld } from './world';

/** Development only (?view=world): the world in the hero canvas, driven from the console as window.world. */
export async function devWorld(root: HTMLElement, canvas: HTMLCanvasElement, hero: HeroScene, settings: TierSettings): Promise<void> {
  const world = await createWorld(hero.resources, settings, { nearTrees: 6, fireflies: 260, reducedMotion: () => false });
  const params = new URLSearchParams(location.search);
  world.setView({ t: Number(params.get('t') ?? 0), lateral: Number(params.get('lat') ?? 0) });
  if (params.get('mode') === 'night') world.setMode('night', false);
  const resize = () => {
    const { width, height } = canvas.getBoundingClientRect();
    hero.renderer.setSize(Math.round(width), Math.round(height), false);
    world.setSize(Math.round(width), Math.round(height));
  };
  new ResizeObserver(resize).observe(canvas);
  resize();
  root.dataset.ready = '';
  let last = performance.now();
  let seconds = 0;
  const frames: number[] = [];
  Object.assign(window, { world, worldFrames: frames });
  const loop = (now: number) => {
    const delta = Math.min(0.1, (now - last) / 1000);
    last = now;
    seconds += delta;
    frames.push(delta * 1000);
    if (frames.length > 300) frames.shift();
    world.render(delta, seconds);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
