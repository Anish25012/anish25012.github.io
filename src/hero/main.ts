import { createDayNight, type DayNight } from './daynight';
import { chooseTier, HERO_GL_ATTRIBUTES, readDeviceInfo, TIER_SETTINGS, tierFromUrl, type DeviceInfo } from './quality';
import { createSeamUniform, STILLS, type Tier } from './types';
import { probeGpu } from './gpuprobe';

/**
 * Starts the hero inside `root` (the element marked data-hero).
 *
 * The day/night controller always runs, so the split, the controls and the saved
 * choice work on every tier. The 3D scene is only loaded on the full and lite
 * tiers; the fallback tier shows still images split by the same seam (in CSS).
 */
export function mountHero(root: HTMLElement, onModeChange?: (mode: DayNight['mode']) => void): DayNight {
  const canvas = root.querySelector<HTMLCanvasElement>('[data-hero-canvas]');
  // The tier is settled at once where no GPU check is needed: no canvas, the stills
  // asked for (?quality=static), data saver, or no WebGL2 at all (so none of the 3D is
  // downloaded). Otherwise it is chosen once the stills are on screen (below), since the
  // check opens a WebGL context, which blocks the page for ~0.15-0.6 s.
  const override = tierFromUrl(location.search);
  let saveData = false;
  try { saveData = !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData; } catch { /* hint blocked */ }
  const webgl2 = typeof WebGL2RenderingContext !== 'undefined';
  let tier: Tier = 'full';
  if (!canvas || override === 'fallback' || (!override && (saveData || !webgl2))) {
    tier = 'fallback';
    root.dataset.tier = tier;
  }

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
  let failed = false;
  const fallBack = (reason: unknown) => {
    failed = true;
    if (reason !== STILLS) console.warn('Hero: showing the still images instead of 3D.', reason);
    tier = 'fallback';
    root.dataset.tier = tier;
  };

  // The stills on screen: decoded, then one frame drawn with them.
  const stills = [...root.querySelectorAll<HTMLImageElement>('.hero__fallback img')];
  const stillsShown = Promise.all(stills.map((img) => img.decode().catch(() => undefined)))
    .then(() => new Promise<void>((done) => requestAnimationFrame(() => setTimeout(done, 0))));

  // The hero's own WebGL context, opened once (it blocks the page for ~0.15-0.6 s, so not
  // before the stills are on screen) and handed to the scene's renderer.
  let gl: WebGL2RenderingContext | null | undefined;
  const openContext = () => {
    if (gl === undefined) {
      try { gl = canvas.getContext('webgl2', HERO_GL_ATTRIBUTES); } catch { gl = null; }
    }
    return gl;
  };

  // The tier: from a worker's GPU check where it can make one (off the main thread, so
  // it's known at once and the scene's downloads start straight away), otherwise from
  // the hero's own context once the stills are up. Resolves to null where the device
  // shows the stills (no WebGL2, a software renderer) or loading has already failed:
  // then nothing is downloaded and no context is kept.
  const plan = (override ? Promise.resolve(null) : probeGpu()).then(async (probed) => {
    if (failed) return null;
    let info: DeviceInfo | null = probed ? { ...readDeviceInfo(window, null), ...probed } : null;
    if (!info && !override) {
      await stillsShown;
      if (failed) return null;
      info = readDeviceInfo(window, openContext());
    }
    tier = chooseTier(info ?? readDeviceInfo(window, null), override);
    root.dataset.tier = tier;
    if (tier === 'fallback') {
      try { gl?.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* nothing to free */ }
      return null;
    }
    return TIER_SETTINGS[tier];
  });
  const context = plan.then(async (settings) => {
    if (!settings) return null;
    await stillsShown;
    return openContext();
  });

  // Load the scene code only when it will be used, so the fallback stays light. (Its
  // models and textures wait for the tier: see createHeroScene.)
  import('./scene')
    .then(({ createHeroScene }) => createHeroScene(canvas, seam, plan, context))
    .then(async (hero) => {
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
