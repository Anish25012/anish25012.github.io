import { createDayNight, type DayNight } from './daynight';
import { chooseTier, FrameGovernor, readDeviceInfo, TIER_SETTINGS, tierFromUrl } from './quality';
import { createSeamUniform, type Tier } from './types';

/**
 * Starts the hero inside `root` (the element marked data-hero).
 *
 * The day/night controller always runs, so the split, the controls and the saved
 * choice work on every tier. The 3D scene is only loaded on the full and lite
 * tiers; the fallback tier shows still images split by the same seam (in CSS).
 */
export function mountHero(root: HTMLElement, onModeChange?: (mode: DayNight['mode']) => void): DayNight {
  const canvas = root.querySelector<HTMLCanvasElement>('[data-hero-canvas]');
  let tier: Tier = canvas ? chooseTier(readDeviceInfo(), tierFromUrl(location.search)) : 'fallback';
  root.dataset.tier = tier;

  // Only the seam lives here; the scene wraps it in its shared uniforms once three loads.
  const seam = createSeamUniform();
  const dayNight = createDayNight({
    root,
    onModeChange,
    onSeam(value) {
      seam.value = value;
      root.style.setProperty('--seam', value.toFixed(4));
    },
  });

  // The name's night glow is clipped at the seam in CSS, which needs the hero's width
  // and the name's left edge in pixels.
  const name = root.querySelector<HTMLElement>('[data-hero-name]');
  if (name) {
    const measure = () => {
      const box = root.getBoundingClientRect();
      root.style.setProperty('--hero-w', `${box.width}px`);
      root.style.setProperty('--name-x', `${name.getBoundingClientRect().left - box.left}px`);
    };
    new ResizeObserver(measure).observe(root);
    document.fonts?.ready.then(measure);
    measure();
  }

  if (tier === 'fallback' || !canvas) return dayNight;
  const fallBack = (reason: unknown) => {
    console.warn('Hero: showing the still images instead of 3D.', reason);
    tier = 'fallback';
    root.dataset.tier = tier;
  };

  // Load the scene code only when it will be used, so the fallback stays light.
  import('./scene')
    .then(({ createHeroScene }) => createHeroScene(canvas, seam, TIER_SETTINGS[tier as 'full' | 'lite']))
    .then((hero) => run(root, canvas, hero, () => tier, (next) => { tier = next; root.dataset.tier = next; }))
    .catch(fallBack);
  return dayNight;
}

type HeroScene = Awaited<ReturnType<typeof import('./scene').createHeroScene>>;

function run(
  root: HTMLElement,
  canvas: HTMLCanvasElement,
  hero: HeroScene,
  getTier: () => Tier,
  setTier: (t: Tier) => void,
): void {
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const governor = new FrameGovernor();
  // ?debug keeps the chosen tier and records frame times in window.heroFrames.
  const debug = new URLSearchParams(location.search).has('debug');
  const frames: number[] = [];
  if (debug) Object.assign(window, { heroFrames: frames });
  let visible = true;
  let frame = 0;
  let last = performance.now();
  let sceneTime = 0;
  let firstFrame = true;

  const resize = () => {
    const { width, height } = canvas.getBoundingClientRect();
    hero.setSize(Math.max(1, Math.round(width)), Math.max(1, Math.round(height)));
  };
  new ResizeObserver(resize).observe(canvas);
  resize();

  // Gentle parallax, but not for touch or reduced motion.
  root.addEventListener('pointermove', (e) => {
    if (motion.matches || e.pointerType !== 'mouse') return;
    const r = root.getBoundingClientRect();
    hero.setPointer(((e.clientX - r.left) / r.width) * 2 - 1, ((e.clientY - r.top) / r.height) * -2 + 1);
  });

  function loop(now: number) {
    frame = 0;
    const delta = Math.min(0.1, Math.max(0, now - last) / 1000);
    last = now;
    // With reduced motion the scene holds still, but the seam still moves.
    if (!motion.matches) sceneTime += delta;
    hero.render(delta, sceneTime);
    if (debug) {
      frames.push(delta * 1000);
      if (frames.length > 300) frames.shift();
    }
    if (firstFrame) {
      firstFrame = false;
      root.dataset.ready = '';
      if (debug) (window as unknown as { heroTiming?: string[] }).heroTiming?.push(`first frame at ${Math.round(now)} ms since page start`);
      governor.reset(now);
    } else if (
      // Browsers slow down frames in covered or unfocused windows; only judge focused ones.
      !debug && getTier() === 'full' && document.hasFocus()
      && governor.sample(delta * 1000, now) === 'downgrade'
    ) {
      // Step down once. The lite tier is the floor here: a slow spell (or a throttled
      // window the focus check missed) shouldn't take the visitor to stills for good.
      console.info('Hero: frames running long, switching to the lighter version.');
      setTier('lite');
      hero.applySettings(TIER_SETTINGS.lite);
    }
    schedule();
  }

  /** Pass resume after a pause, so the time away isn't counted as one long frame. */
  function schedule(resume = false) {
    if (frame || !visible || document.hidden || getTier() === 'fallback') return;
    if (resume) last = performance.now();
    frame = requestAnimationFrame(loop);
  }

  function pause() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
  }

  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) {
      governor.reset(performance.now());
      schedule(true);
    } else pause();
  }).observe(root);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause();
    else {
      governor.reset(performance.now());
      schedule(true);
    }
  });

  schedule(true);
}
