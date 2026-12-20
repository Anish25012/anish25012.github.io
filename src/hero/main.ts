import { createDayNight, type DayNight } from './daynight';
import { chooseTier, readDeviceInfo, TIER_SETTINGS, tierFromUrl } from './quality';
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
  // The sun/moon pill is the one day/night control for the whole site: it starts in the
  // hero's markup and moves to the page once wired (see stage.css), keeping its own seam.
  const pill = root.querySelector<HTMLElement>('.hero__switch');
  const dayNight = createDayNight({
    root,
    onModeChange,
    onSeam(value) {
      seam.value = value;
      root.style.setProperty('--seam', value.toFixed(4));
      pill?.style.setProperty('--seam', value.toFixed(4));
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

  if (pill) {
    pill.classList.add('site-switch');
    document.body.append(pill);
  }

  mountSealRepaint(root);

  if (tier === 'fallback' || !canvas) return dayNight;
  const fallBack = (reason: unknown) => {
    console.warn('Hero: showing the still images instead of 3D.', reason);
    tier = 'fallback';
    root.dataset.tier = tier;
  };

  // Load the scene code only when it will be used, so the fallback stays light.
  import('./scene')
    .then(({ createHeroScene }) => createHeroScene(canvas, seam, TIER_SETTINGS[tier as 'full' | 'lite']))
    .then(async (hero) => {
      if (new URLSearchParams(location.search).get('view') === 'world') {
        const { devWorld } = await import('../world/dev');
        return devWorld(root, canvas, hero, TIER_SETTINGS[tier as 'full' | 'lite']);
      }
      const { runStage } = await import('../world/stage');
      runStage({
        root, canvas, hero,
        getTier: () => tier,
        setTier: (next) => { tier = next; root.dataset.tier = next; },
        mode: () => dayNight.mode,
      });
    })
    .catch(fallBack);
  return dayNight;
}

/**
 * Hovering (or tapping) the 灯 seal re-paints the ink wash behind the name: the same
 * two opposing slides as the entrance. Not with reduced motion, and not while a
 * re-paint is still running.
 */
function mountSealRepaint(root: HTMLElement): void {
  const seal = root.querySelector<HTMLElement>('[data-hero-seal]');
  const move = root.querySelector<HTMLElement>('.hero__wash-move');
  const ink = root.querySelector<HTMLElement>('.hero__wash-ink');
  if (!seal || !move || !ink || typeof move.animate !== 'function') return;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const timing: KeyframeAnimationOptions = { duration: 1100, easing: 'cubic-bezier(0.55, 0.1, 0.25, 1)' };
  let running: Animation | undefined;
  const repaint = () => {
    if (motion.matches || running?.playState === 'running') return;
    running = move.animate([{ transform: 'translateX(-100%)' }, { transform: 'none' }], timing);
    ink.animate([{ transform: 'translateX(100%)' }, { transform: 'none' }], timing);
  };
  seal.addEventListener('pointerenter', repaint);
}
