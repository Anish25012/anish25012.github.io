import { TIER_SETTINGS, FrameGovernor } from '../hero/quality';
import type { HeroScene } from '../hero/scene';
import type { Tier } from '../hero/types';
import { on } from '../site/events';
import { visibleTheme } from '../site/theme';
import { createSlices, type Slices } from './slices';
import type { World } from './world';

/**
 * One fixed canvas behind the whole page. At the top it draws the lakeside hero;
 * once the visitor scrolls on, the hero slices apart (see slices.ts) onto the sakura
 * world, which then follows the page: each section has a station on the camera's
 * path through the grove (see path.ts). Only one of the two scenes draws per frame.
 *
 * Scrolling is never held for long: the cinematic eases the page down to the
 * projects, but a fast scroll, a key or a link skips it to its end, and a jump
 * straight past the hero (a link, the End key) switches with no cinematic at all.
 */

type State = 'hero' | 'opening' | 'world' | 'closing';

/** How long the cinematic takes, in ms. */
const OPEN_MS = 2400;
const CLOSE_MS = 1700;
/** A scroll gesture bigger than this (px) during the cinematic skips to its end. */
const SKIP_DISTANCE = 1400;

export interface StageOptions {
  root: HTMLElement;
  canvas: HTMLCanvasElement;
  hero: HeroScene;
  getTier: () => Tier;
  setTier: (tier: Tier) => void;
  /** The visitor's current day/night choice. */
  mode: () => 'day' | 'night' | 'split';
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

export function runStage(options: StageOptions): void {
  const { root, canvas, hero, getTier, setTier } = options;
  const html = document.documentElement;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const phone = window.matchMedia('(max-width: 700px), (pointer: coarse)');
  const governor = new FrameGovernor();
  const debug = new URLSearchParams(location.search).has('debug');
  const frames: number[] = [];
  if (debug) Object.assign(window, { heroFrames: frames });

  html.dataset.stage = 'hero';
  let state: State = 'hero';
  let world: World | null = null;
  let slices: Slices | null = null;
  let wantSnapshot = false;
  /** The world's first draw compiles its post passes and fills its render targets: do it
   *  once, hidden under the hero, so that work never stalls the cinematic. */
  let warmWorld = false;
  let frame = 0;
  let last = performance.now();
  let sceneTime = 0;
  let firstFrame = true;
  let pageVisible = true;

  // ---- sizes -------------------------------------------------------------------

  const resize = () => {
    const { width, height } = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    hero.setSize(w, h);
    world?.setSize(w, h);
  };
  new ResizeObserver(resize).observe(canvas);
  resize();

  // ---- the world loads in the background once the hero is up ---------------------

  const loadWorld = () => import('./world').then(async ({ createWorld }) => {
    const tier = getTier() === 'full' ? 'full' : 'lite';
    world = await createWorld(hero.resources, TIER_SETTINGS[tier], {
      nearTrees: tier === 'full' ? 8 : 4,
      fireflies: tier === 'full' ? 260 : phone.matches ? 0 : 120,
      reducedMotion: () => motion.matches,
    });
    world.setMode(visibleTheme(options.mode()), false);
    resize();
    warmWorld = true;
    if (debug) Object.assign(window, { world });
  }).catch((error) => console.warn('World: could not load the sakura world.', error));

  on('aj:mode', ({ mode }) => world?.setMode(visibleTheme(mode), !motion.matches));
  // Easter eggs (src/eggs): the hanami storm, and fireflies gathering into 灯. The hero
  // has no storm of its own, so one asked for there plays when the world appears.
  let hanamiPending = false;
  on('aj:hanami', () => {
    if (world && (state === 'world' || state === 'opening')) world.hanami();
    else hanamiPending = true;
  });
  on('aj:firefly-gather', ({ x, y }) => {
    if (state === 'world') world?.gather((x / innerWidth) * 2 - 1, (y / innerHeight) * -2 + 1);
  });

  // ---- where the page is: which station the camera is at -------------------------

  const sections = () => [
    ...document.querySelectorAll<HTMLElement>('#projects > section'),
    document.getElementById('skills'),
    document.getElementById('contact'),
  ].filter((e): e is HTMLElement => !!e);

  const projectsTop = () => (document.getElementById('projects')?.getBoundingClientRect().top ?? innerHeight) + scrollY;

  /** Station 0 (the great tree) when the projects reach the top; station k at the middle of section k. */
  function stationAt(y: number): number {
    const anchors = [projectsTop(), ...sections().map((s) => {
      const r = s.getBoundingClientRect();
      return r.top + scrollY + r.height / 2 - innerHeight / 2;
    })];
    if (y <= anchors[0]) return 0;
    for (let i = 0; i < anchors.length - 1; i++) {
      if (y < anchors[i + 1]) return i + (y - anchors[i]) / Math.max(1, anchors[i + 1] - anchors[i]);
    }
    return anchors.length - 1;
  }

  // Text the petals and fireflies keep off.
  const TEXT = '.project__head, .story__panel[data-active], .story__nav, #skills .eyebrow, #skills .section-title, #skills .strip, #contact .eyebrow, #contact .section-title, #contact .role, #contact .actions';
  function textRects() {
    const out: DOMRect[] = [];
    for (const el of document.querySelectorAll<HTMLElement>(TEXT)) {
      const r = el.getBoundingClientRect();
      if (r.bottom > 0 && r.top < innerHeight && r.width > 0) out.push(r);
      if (out.length === 8) break;
    }
    return out;
  }

  // ---- the cinematic -------------------------------------------------------------

  let scrollAnim: { from: number; to: number; start: number; ms: number } | null = null;
  let gesture = 0;

  function open(instant: boolean) {
    if (state === 'opening' || state === 'world') return;
    state = 'opening';
    html.dataset.stage = 'opening';
    root.dataset.sliced = '';
    if (instant || motion.matches || !slices) {
      finishOpen();
      return;
    }
    slices.open(OPEN_MS);
    scrollAnim = { from: scrollY, to: projectsTop(), start: performance.now(), ms: OPEN_MS };
    gesture = 0;
  }

  function finishOpen() {
    slices?.finish();
    slices?.hide();
    scrollAnim = null;
    state = 'world';
    html.dataset.stage = 'world';
  }

  function close(instant: boolean) {
    if (state === 'closing' || state === 'hero') return;
    state = 'closing';
    html.dataset.stage = 'closing';
    if (instant || motion.matches) {
      finishClose();
      return;
    }
    // A fresh picture of the hero (the mode may have changed), then fly the slices home.
    wantSnapshot = true;
    scrollAnim = { from: scrollY, to: 0, start: performance.now(), ms: CLOSE_MS };
    gesture = 0;
  }

  function finishClose() {
    slices?.finish();
    slices?.hide();
    scrollAnim = null;
    delete root.dataset.sliced;
    state = 'hero';
    html.dataset.stage = 'hero';
  }

  /** A big scroll gesture, a key or a link during the cinematic: jump to its end. */
  function skip() {
    if (scrollAnim) scrollTo({ top: scrollAnim.to, behavior: 'instant' });
    lastScroll = scrollY;
    if (state === 'opening') finishOpen();
    else if (state === 'closing') finishClose();
  }

  let lastScroll = scrollY;
  let lastScrollTime = performance.now();
  let scrollSpeed = 0;
  addEventListener('scroll', () => {
    const now = performance.now();
    const dy = scrollY - lastScroll;
    scrollSpeed = (dy / innerHeight) / Math.max(0.001, (now - lastScrollTime) / 1000);
    lastScroll = scrollY;
    lastScrollTime = now;
    if (scrollAnim) return; // our own easing
    const top = projectsTop();
    if (state === 'hero' && dy > 0 && scrollY > 2) open(scrollY > innerHeight * 0.9);
    else if (state === 'world' && dy < 0 && scrollY < top - innerHeight * 0.06) close(scrollY < 2 && top > innerHeight * 0.5 && dy < -innerHeight * 0.5);
  }, { passive: true });

  addEventListener('wheel', (e) => {
    if (!scrollAnim) return;
    gesture += Math.abs(e.deltaY) * (e.deltaMode === 1 ? 40 : 1);
    if (gesture > SKIP_DISTANCE) skip();
  }, { passive: true });
  addEventListener('touchmove', () => { if (scrollAnim) skip(); }, { passive: true });
  addEventListener('keydown', (e) => {
    if (scrollAnim && !e.metaKey && !e.ctrlKey && !e.altKey) skip();
  });
  document.addEventListener('click', (e) => {
    if (scrollAnim && (e.target as Element).closest('a[href^="#"]')) skip();
  }, true);

  // ---- pointer and clicks in the world ---------------------------------------------

  addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || motion.matches) return;
    const x = (e.clientX / innerWidth) * 2 - 1;
    const y = (e.clientY / innerHeight) * -2 + 1;
    if (state === 'hero') hero.setPointer(x, y);
    else world?.setPointer(x, y);
  }, { passive: true });
  document.addEventListener('pointerleave', () => world?.clearPointer());

  // Clicks on the scene (not on text or controls): the hero's easter eggs, or a petal
  // burst from a tree in the world.
  document.addEventListener('click', (e) => {
    const target = e.target as Element;
    if (target.closest('a, button, input, label, [data-fx], [data-hero-seal], p, h1, h2, h3, li, .walk, .tag')) return;
    const x = (e.clientX / innerWidth) * 2 - 1;
    const y = (e.clientY / innerHeight) * -2 + 1;
    if (state === 'hero' && root.contains(target)) hero.click(x, y);
    else if (state === 'world') world?.click(x, y);
  });

  // ---- the loop ----------------------------------------------------------------

  function loop(now: number) {
    frame = 0;
    const delta = Math.min(0.1, Math.max(0, now - last) / 1000);
    last = now;
    if (!motion.matches) sceneTime += delta;

    // Our eased scroll for the cinematic.
    if (scrollAnim) {
      const k = Math.min(1, (now - scrollAnim.start) / scrollAnim.ms);
      scrollTo({ top: scrollAnim.from + (scrollAnim.to - scrollAnim.from) * ease(k), behavior: 'instant' });
      lastScroll = scrollY;
      if (k >= 1) {
        if (state === 'opening') finishOpen();
        else if (state === 'closing') finishClose();
      }
    }

    const showWorld = world && (state === 'world' || state === 'opening');
    if (showWorld && world) {
      if (hanamiPending) {
        hanamiPending = false;
        world.hanami();
      }
      world.setView({ t: stationAt(scrollY), lateral: 0 });
      world.setIntro(state === 'opening' && scrollAnim ? ease(Math.min(1, (now - scrollAnim.start) / scrollAnim.ms)) : 1);
      world.setScrollSpeed(scrollAnim ? 0 : scrollSpeed);
      scrollSpeed *= 0.9;
      world.setTextRects(textRects());
      world.render(delta, sceneTime);
    } else if (state === 'hero' || state === 'closing' || !world) {
      if (warmWorld && world) {
        warmWorld = false;
        world.setView({ t: 0, lateral: 0 });
        world.setIntro(0);
        world.render(0, sceneTime);
      }
      hero.render(delta, sceneTime);
      if (wantSnapshot) {
        // Right after drawing, while the frame is still in the drawing buffer.
        wantSnapshot = false;
        slices ??= createSlices({ root, canvas, phone: phone.matches });
        slices.capture();
        if (state === 'closing') slices.close(CLOSE_MS);
      }
    }

    if (debug) {
      frames.push(delta * 1000);
      if (frames.length > 300) frames.shift();
    }
    if (firstFrame) {
      firstFrame = false;
      root.dataset.ready = '';
      governor.reset(now);
      // The world loads once the hero is showing, so it never delays the first frame.
      const idle = (window as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => void }).requestIdleCallback;
      if (idle) idle(() => loadWorld(), { timeout: 1500 });
      else setTimeout(loadWorld, 300);
    } else if (!debug && getTier() === 'full' && document.hasFocus() && governor.sample(delta * 1000, now) === 'downgrade') {
      console.info('Stage: frames running long, switching to the lighter version.');
      setTier('lite');
      hero.applySettings(TIER_SETTINGS.lite);
      world?.applySettings(TIER_SETTINGS.lite);
    }
    schedule();
  }

  // Before the first scroll, keep a picture of the hero ready for the cinematic.
  const primeSnapshot = () => { if (state === 'hero' && !motion.matches) wantSnapshot = true; };
  addEventListener('wheel', primeSnapshot, { passive: true });
  addEventListener('touchstart', primeSnapshot, { passive: true });
  addEventListener('keydown', primeSnapshot);
  setTimeout(primeSnapshot, 1200);

  function schedule(resume = false) {
    if (frame || !pageVisible || document.hidden || getTier() === 'fallback') return;
    if (resume) last = performance.now();
    frame = requestAnimationFrame(loop);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
    } else {
      governor.reset(performance.now());
      schedule(true);
    }
  });
  pageVisible = true;
  schedule(true);

  // Arriving part-way down the page (a link to #projects, a reload): straight to the world.
  if (scrollY > innerHeight * 0.5) open(true);
}
