import { TIER_SETTINGS, FrameGovernor, STRUGGLED_KEY } from '../hero/quality';
import { RenderScaler, rememberScale, rememberedScale, scaleFromUrl } from '../hero/renderscale';
import type { HeroScene } from '../hero/scene';
import type { Tier } from '../hero/types';
import { on } from '../site/events';
import { visibleTheme } from '../site/theme';
import { createCut, type Cut } from './cut';
import { mountStops, type Stops, type Travel } from '../journey/stops';
import type { TransitionKind, World } from './world';

/**
 * One fixed canvas behind the whole page. At the first stop it draws the lakeside hero;
 * the first move on splits it open with a samurai cut (see cut.ts) onto the sakura
 * world, and the camera flies on to the first project. From then on each move between
 * stops (src/journey/stops.ts) is a flight along the path through the grove (path.ts).
 * Only one of the two scenes draws per frame.
 *
 * Nothing waits on the cinematic: a new move during it cuts it short and flies on.
 * The cinematic itself waits for the world, though: the first move off the hero is held
 * (stops.ts) until the world has loaded and warmed up under the hero and the hero's
 * picture has been taken, so the cut and the first flight never share a frame with
 * loading. Over a real connection the world can still be on its way seconds after the
 * hero appears.
 */

type State = 'hero' | 'opening' | 'world' | 'closing';

/** Back to the hero: the halves slide home over this long (ms). */
const CLOSE_MS = 900;
/** Reduced motion: a move is a fade to the page colour and back over this long (ms). */
const FADE_MS = 560;
/** A held first move goes ahead anyway after this long (ms), world or not. */
const WAIT_MAX = 15000;

export interface StageOptions {
  root: HTMLElement;
  canvas: HTMLCanvasElement;
  hero: HeroScene;
  getTier: () => Tier;
  setTier: (tier: Tier) => void;
  /** The visitor's current day/night choice. */
  mode: () => 'day' | 'night' | 'split';
  /** The name's ink animation: finished before the cut slices the name, replayed on return. */
  ink?: { finish(): void; hide(): void; replay(): void };
}

/** Ease in and out, gently: a walk that sets off and settles. */
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const easeDerivative = (t: number) => (t < 0.5 ? 12 * t * t : 6 * (-2 * t + 2) ** 2 / 2);

export function runStage(options: StageOptions): void {
  const { root, canvas, hero, getTier, setTier, ink } = options;
  const html = document.documentElement;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const phone = window.matchMedia('(max-width: 700px), (pointer: coarse)');
  const governor = new FrameGovernor();
  const debug = new URLSearchParams(location.search).has('debug');
  const frames: number[] = [];
  /** Debug only: hold the cinematic's clock still, for frame-by-frame captures. */
  let held = false;
  if (debug) Object.assign(window, { heroFrames: frames, stageHold: (on: boolean) => { held = on; } });

  html.dataset.stage = 'hero';
  let state: State = 'hero';
  let world: World | null = null;
  let cut: Cut | null = null;
  let wantSnapshot = false;
  /** The world's first draw compiles its post passes and fills its render targets: do it
   *  once, hidden under the hero, so that work never stalls the cinematic. */
  let warmWorld = false;
  /** The warm-up under the hero, one stop per frame: the next stop to draw, or null. */
  let warmStep: number | null = null;
  /** The world is loaded and warmed (or failed to load: then the stage goes on without it). */
  let worldReady = false;
  let frame = 0;
  let last = performance.now();
  let sceneTime = 0;
  let firstFrame = true;
  let pageVisible = true;
  /** Switching to the lighter version: its shaders compile in the background meanwhile. */
  let switching = false;
  /** The governor asked for the lighter version: it switches at the next rest. */
  let downgrade = false;
  /**
   * The lighter version keeps itself smooth by drawing the picture smaller when frames run
   * long (renderscale.ts). The full version is left exactly as it is.
   */
  const scaler = new RenderScaler();
  const fixedScale = scaleFromUrl(location.search);
  /** The scale the scaler asked for: applied at the next rest. */
  let wantScale: number | null = null;

  // ---- sizes -------------------------------------------------------------------

  const resize = () => {
    const { width, height } = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    hero.setSize(w, h);
    world?.setSize(w, h);
  };
  let seenSize = '';
  new ResizeObserver(() => {
    resize();
    // A different size on screen: what was too slow before may not be now.
    const { width, height } = canvas.getBoundingClientRect();
    const key = `${Math.round(width)}x${Math.round(height)}`;
    if (seenSize && key !== seenSize) scaler.resized(performance.now());
    seenSize = key;
  }).observe(canvas);
  resize();

  /** Draws the picture at `scale` from now on; the frame holds while its shaders compile. */
  const applyScale = (scale: number) => {
    switching = true;
    hero.setRenderScale(scale);
    // (For the tests and the measuring scripts.)
    root.dataset.renderScale = String(scale);
    resize();
    const { width, height } = canvas.getBoundingClientRect();
    if (fixedScale === null) rememberScale(scale, width, height);
    // The smallest picture and still behind: the next visit may play the recordings instead
    // (prefersRecorded in quality.ts).
    if (fixedScale === null && scale <= 0.5) { try { localStorage.setItem(STRUGGLED_KEY, '1'); } catch { /* storage blocked */ } }
    hero.compile()
      .catch(() => undefined)
      .finally(() => {
        switching = false;
        const now = performance.now();
        scaler.applied(scale, now);
        governor.reset(now);
      });
  };
  {
    // Start from the test switch, or from what this device settled on last time.
    const { width, height } = canvas.getBoundingClientRect();
    const start = fixedScale ?? (getTier() === 'lite' ? rememberedScale(width, height) : null);
    if (start !== null && start < 1) {
      scaler.start(start);
      hero.setRenderScale(fixedScale ?? scaler.scale);
      root.dataset.renderScale = String(hero.renderScale);
      resize();
    }
  }

  // ---- the world loads in the background once the hero is up ---------------------

  const loadWorld = () => import('./world').then(async ({ createWorld }) => {
    const tier = getTier() === 'full' ? 'full' : 'lite';
    world = await createWorld(hero.resources, TIER_SETTINGS[tier], {
      nearTrees: tier === 'full' ? 8 : 4,
      keepTrees: debug && new URLSearchParams(location.search).has('keeptrees') ? 24 : undefined,
      fireflies: tier === 'full' ? 260 : phone.matches ? 0 : 120,
      reducedMotion: () => motion.matches,
    });
    world.setMode(visibleTheme(options.mode()), false);
    resize();
    warmWorld = true;
    warmStep = 0;
    if (debug) Object.assign(window, { world, heroScene: hero });
  }).catch((error) => {
    console.warn('World: could not load the sakura world.', error);
    worldReady = true;
  });

  // ---- ready for the first move: the world warmed, the hero's picture taken ---------

  const isReady = () => worldReady && !!cut;
  // (For scripts/record: the offline recording starts once the first move could play.)
  if (debug) Object.assign(window, { stageReady: isReady });
  let waiters: (() => void)[] = [];
  let giveUp = 0;
  const release = () => {
    window.clearTimeout(giveUp);
    giveUp = 0;
    const now = waiters;
    waiters = [];
    now.forEach((fn) => fn());
  };
  const whenReady = (fn: () => void) => {
    if (isReady()) return fn();
    waiters.push(fn);
    giveUp ||= window.setTimeout(release, WAIT_MAX);
  };

  on('aj:mode', ({ mode }) => world?.setMode(visibleTheme(mode), !motion.matches));
  // Easter eggs (src/eggs): the hanami storm (a gust over the lake at the top, a storm
  // of blossom in the grove), and fireflies gathering into 灯.
  on('aj:hanami', () => {
    if (world && (state === 'world' || state === 'opening')) world.hanami();
    else hero.hanami();
  });
  on('aj:firefly-gather', ({ x, y }) => {
    if (state === 'world') world?.gather((x / innerWidth) * 2 - 1, (y / innerHeight) * -2 + 1);
  });

  // ---- the stops: travelling between them ----------------------------------------

  /** The camera's place on the path, as a fractional station index. */
  let viewT = 0;
  /** A flight along the path: waits `delay` ms, then eases from `from` to `to` over `ms`. */
  let flight: { from: number; to: number; start: number; delay: number; ms: number } | null = null;
  /** The cut's reveal, for the camera's push in through the gap. */
  let intro: { start: number; delay: number; ms: number } | null = null;
  let flightSpeed = 0;
  /** A transition's companion in the world (see TRANSITIONS), 0..1 over `ms`. */
  let companion: { start: number; ms: number } | null = null;
  const endCompanion = () => { if (companion) world?.setTransition(null); companion = null; };
  let pending: number[] = [];
  const later = (ms: number, fn: () => void) => { pending.push(window.setTimeout(fn, ms)); };
  const clearLater = () => { pending.forEach(clearTimeout); pending = []; };
  const progress = (a: { start: number; delay: number; ms: number }, now: number) =>
    Math.min(1, Math.max(0, (now - a.start - a.delay) / Math.max(1, a.ms)));

  const stationOf = (stop: number) => (stop === 0 ? 0 : Number(stopEls()[stop]?.dataset.station ?? stop));
  const stopEls = () => [root, ...document.querySelectorAll<HTMLElement>('main [data-stop], body > [data-stop]')];

  function openHero(to: number, delay: number, ms: number) {
    state = 'opening';
    html.dataset.stage = 'opening';
    root.dataset.sliced = '';
    flight = { from: 0, to, start: performance.now(), delay, ms };
  }

  function finishOpen() {
    cut?.finish();
    cut?.hide();
    intro = null;
    state = 'world';
    html.dataset.stage = 'world';
  }

  function finishClose() {
    cut?.finish();
    cut?.hide();
    flight = null;
    intro = null;
    viewT = 0;
    delete root.dataset.sliced;
    const back = state !== 'hero';
    state = 'hero';
    html.dataset.stage = 'hero';
    // Back at the hero: the brush sweeps the name in again (quickly).
    if (back) ink?.replay();
  }

  /** How long a flight between two stations takes: about a second, a little more for longer jumps. */
  const flightMs = (a: number, b: number) => Math.min(1500, 1050 + 160 * Math.max(0, Math.abs(b - a) - 1));

  /**
   * The transitions forward from one stop to the next (keyed by the station arrived at):
   * the companion starts `lift` ms before the camera moves, the flight takes `fly` ms and
   * the companion plays out over `ms`. Short, and any new move ends them at once.
   */
  const TRANSITIONS: Partial<Record<number, { kind: TransitionKind; lift: number; fly: number; ms: number }>> = {
    2: { kind: 'crane', lift: 380, fly: 1300, ms: 1900 }, // Stealth → Aurora
    3: { kind: 'ribbon', lift: 200, fly: 1450, ms: 2000 }, // Aurora → Java
    4: { kind: 'papers', lift: 300, fly: 1400, ms: 2000 }, // Java → skills
    5: { kind: 'streamers', lift: 250, fly: 1400, ms: 2100 }, // skills → contact
  };

  function travel(from: number, to: number, how: Travel): number {
    clearLater();
    endCompanion();
    // Leaving the hero: the name is finished at once, so the cut slices the whole name.
    if (to !== 0 && state === 'hero') ink?.finish();
    const target = stationOf(to);
    if (how === 'instant') {
      if (to === 0) finishClose();
      else {
        if (state !== 'world') { root.dataset.sliced = ''; finishOpen(); }
        flight = null;
        viewT = target;
      }
      return 0;
    }
    if (how === 'calm') {
      // Reduced motion: a quiet fade to the page colour and back, the camera moved while hidden.
      html.dataset.fading = '';
      later(FADE_MS / 2, () => {
        if (to === 0) finishClose();
        else {
          if (state !== 'world') { root.dataset.sliced = ''; finishOpen(); }
          flight = null;
          viewT = target;
        }
      });
      later(FADE_MS, () => { delete html.dataset.fading; });
      return FADE_MS;
    }
    if (to === 0) {
      // Back to the hero: a fresh picture of it (the mode may have changed), then the halves slide home.
      if (state === 'hero') return 0;
      flight = null;
      intro = null;
      state = 'closing';
      html.dataset.stage = 'closing';
      // The picture the halves close on has no name yet: it is brushed in once they meet.
      ink?.hide();
      wantSnapshot = true;
      later(CLOSE_MS, finishClose);
      return CLOSE_MS;
    }
    if (state === 'hero' || state === 'closing') {
      if (state === 'closing') { cut?.finish(); cut?.hide(); }
      if (!cut) {
        // No picture of the hero yet (a very quick first move): straight into the grove.
        root.dataset.sliced = '';
        finishOpen();
        viewT = 0;
        flight = { from: 0, to: target, start: performance.now(), delay: 0, ms: flightMs(0, target) };
        return flight.ms;
      }
      // The samurai cut, flowing straight into the flight to the first stop.
      const timing = cut.open();
      const ms = timing.reveal + 250 + 160 * Math.max(0, target - 1);
      viewT = 0;
      intro = { start: performance.now(), delay: timing.hold, ms: timing.reveal };
      openHero(target, timing.hold, ms);
      later(timing.hold + ms, finishOpen);
      return timing.hold + ms;
    }
    // Between stops in the grove (a move during the cut cuts it short and flies on).
    if (state === 'opening') finishOpen();
    const step = TRANSITIONS[target];
    if (world && step && state === 'world' && !flight && Math.abs(viewT - (target - 1)) < 0.01) {
      const now = performance.now();
      world.beginTransition(step.kind, target - 1);
      companion = { start: now, ms: step.ms };
      flight = { from: viewT, to: target, start: now, delay: step.lift, ms: step.fly };
      return step.lift + step.fly;
    }
    flight = { from: viewT, to: target, start: performance.now(), delay: 0, ms: flightMs(viewT, target) };
    return flight.ms;
  }

  const motionNight = () => visibleTheme(options.mode()) === 'night';
  const stops: Stops = mountStops(root, { travel, ready: isReady, whenReady }, { reducedMotion: () => motion.matches, night: motionNight });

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
    if (target.closest('a, button, input, label, [data-fx], [data-hero-seal], [data-kana], p, h1, h2, h3, li, .tag, [data-book], [data-ema], [data-slips]')) return;
    const x = (e.clientX / innerWidth) * 2 - 1;
    const y = (e.clientY / innerHeight) * -2 + 1;
    if (state === 'hero' && root.contains(target)) hero.click(x, y);
    else if (state === 'world') world?.click(x, y);
  });

  // ---- the loop ----------------------------------------------------------------

  function loop(now: number) {
    frame = 0;
    const frameMs = Math.max(0, now - last);
    if (switching) {
      // The picture holds still (the canvas keeps its last frame) while the lighter
      // shaders compile; the page stays responsive. Timed moves wait with it.
      last = now;
      if (flight) flight.start += frameMs;
      if (companion) companion.start += frameMs;
      if (intro) intro.start += frameMs;
      schedule();
      return;
    }
    const delta = Math.min(0.1, frameMs / 1000);
    last = now;
    if (!motion.matches) sceneTime += delta;

    // The flight along the path.
    if (held) {
      if (flight) flight.start += delta * 1000;
      if (companion) companion.start += delta * 1000;
      if (intro) intro.start += delta * 1000;
    }
    flightSpeed = 0;
    if (flight) {
      const k = progress(flight, now);
      viewT = flight.from + (flight.to - flight.from) * ease(k);
      flightSpeed = ((flight.to - flight.from) * easeDerivative(k)) / (flight.ms / 1000);
      if (k >= 1) flight = null;
    }

    const showWorld = world && (state === 'world' || state === 'opening');
    if (showWorld && world) {
      if (warmWorld) {
        // Opened straight at a stop (a #link), or moved on before the warm-up was done: it
        // happens here instead of on the hero.
        warmWorld = false;
        warmStep = null;
        world.precompile();
        worldReady = true;
      }
      world.setView({ t: viewT, lateral: 0 });
      // The camera pushes in through the gap as the halves part, easing out into the walk.
      world.setIntro(state === 'opening' && intro ? 1 - (1 - progress(intro, now)) ** 3 : 1);
      // The petals swirl in the camera's wake.
      world.setScrollSpeed(flightSpeed * 0.8);
      if (companion) {
        const k = (now - companion.start) / companion.ms;
        world.setTransition(Math.min(1, k));
        if (k >= 1) companion = null;
      }
      world.render(delta, sceneTime);
      stops.update(world, now);
      world.setTextRects(stops.textRects().slice(0, 8));
    } else if (state === 'hero' || state === 'closing' || !world) {
      if (warmStep !== null && world) {
        // One stop of the warm-up per frame, drawn under the hero (which then draws over it).
        world.setView({ t: 0, lateral: 0 });
        world.setIntro(0);
        if (!world.precompileStation(warmStep++)) {
          warmStep = null;
          warmWorld = false;
          world.render(0, sceneTime);
          // Then the first stop's book, and the stage is ready a moment after that.
          window.setTimeout(() => stops.warm(), 300);
          window.setTimeout(() => { worldReady = true; }, 650);
        }
      }
      hero.render(delta, sceneTime);
      stops.update(null, now);
      if (wantSnapshot) {
        // Right after drawing, while the frame is still in the drawing buffer.
        wantSnapshot = false;
        const first = !cut;
        cut ??= createCut({ root, canvas, phone: phone.matches });
        cut.capture();
        if (first && state === 'hero' && !motion.matches) cut.rehearse();
        if (state === 'closing') cut.close(CLOSE_MS);
      }
      if (waiters.length && state === 'hero' && isReady()) {
        // A held move goes now, with a picture of the hero as it is this moment.
        cut!.capture();
        release();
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
      // The hero's picture for the cut, from the next frame on.
      wantSnapshot = true;
      // The world loads once the hero is showing, so it never delays the first frame.
      const idle = (window as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => void }).requestIdleCallback;
      const start = () => {
        if (idle) idle(() => loadWorld(), { timeout: 1500 });
        else setTimeout(loadWorld, 300);
      };
      // On the lighter tier the stills are still fading out over the live scene (900 ms,
      // hero.css): the world's loading stalls a weak card, so it waits for the fade.
      const tier = getTier();
      if (tier !== 'fallback' && tier !== 'recorded' && TIER_SETTINGS[tier].afterInk && !motion.matches) setTimeout(start, 950);
      else start();
    } else if (!worldReady || warmStep !== null || waiters.length || state === 'opening' || state === 'closing') {
      // Loading, warming up or the cinematic: not the frames to judge the device by. (It
      // starts again with its own settling time once they're over.)
      governor.reset(now);
      scaler.reset(now);
    } else if (!debug && getTier() === 'full' && document.hasFocus() && governor.sample(frameMs, now) === 'downgrade') {
      downgrade = true;
    } else if (getTier() === 'lite' && fixedScale === null && document.hasFocus()) {
      // Judged at rest: a flight's frames also carry the page's own work, which a
      // smaller picture would not speed up.
      if (flight || companion) scaler.reset(now);
      else wantScale = scaler.sample(frameMs, now) ?? wantScale;
    }
    // Change the picture's size at rest only, like the switch below.
    if (wantScale !== null && !downgrade && !flight && !companion && state !== 'opening' && state !== 'closing') {
      const scale = wantScale;
      wantScale = null;
      if (scale !== hero.renderScale) applyScale(scale);
    }
    // Switch at rest only (between moves), so a held picture never interrupts a flight.
    if (downgrade && !flight && !companion && state !== 'opening' && state !== 'closing') {
      downgrade = false;
      console.info('Stage: frames running long, switching to the lighter version.');
      setTier('lite');
      hero.applySettings(TIER_SETTINGS.lite);
      world?.applySettings(TIER_SETTINGS.lite);
      switching = true;
      Promise.all([hero.compile(), world?.compile()])
        .catch(() => undefined)
        .finally(() => { switching = false; governor.reset(performance.now()); scaler.reset(performance.now()); });
    }
    schedule();
  }

  // Before the first scroll, keep a picture of the hero ready for the cinematic.
  const primeSnapshot = () => { if (state === 'hero') wantSnapshot = true; };
  addEventListener('wheel', primeSnapshot, { passive: true });
  addEventListener('touchstart', primeSnapshot, { passive: true });
  addEventListener('keydown', primeSnapshot);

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
      scaler.reset(performance.now());
      schedule(true);
    }
  });
  pageVisible = true;
  schedule(true);

}
