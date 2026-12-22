import {
  Box3,
  Color,
  DirectionalLight,
  EquirectangularReflectionMapping,
  LoadingManager,
  type Material,
  Mesh,
  MeshStandardMaterial,
  NoToneMapping,
  Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  PMREMGenerator,
  type PointLight,
  Raycaster,
  Scene,
  ShaderChunk,
  SRGBColorSpace,
  type Texture,
  TextureLoader,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { prepareHdr } from './hdr';
import { inkSettled, nameReady } from './ink/settled';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { versioned } from '../site/assets';
import { createKoi } from './koi';
import { createFloatingLanterns, flicker, lanternLight, makeGlassGlow } from './lanterns';
import { applyDayNight, createNightEnvironment, prepareDayNightChunks } from './lighting';
import { createPetals } from './petals';
import { createPost } from './post';
import { modelUrl, type TierSettings } from './quality';
import { createSky, lightDirection, type SkyCrop } from './sky';
import { createTerrain, type GroundTextures } from './terrain';
import type { IUniform } from 'three';
import { createSharedUniforms } from './uniforms';
import { createWater } from './water';
import { compileFrame } from './warmup';
import { STILLS } from './types';

const BASE = '/hero';

/** Where everything sits, in metres. The camera looks down the lake towards -z. */
const LAYOUT = {
  camera: { position: new Vector3(3, 2.3, 20), target: new Vector3(-6, 6, -100), fov: 38 },
  tree: { x: -21, z: -4, scale: 0.95, rotation: 0.6 },
  /** Its shore end (local z = -12) sits at the waterline near (-6, 0); it runs out into the lake. */
  jetty: { x: -0.8, z: -10.8, rotation: 2.7, y: -0.25 },
  shoreLanterns: [
    { x: -16, z: 9, scale: 2.2 },
    { x: -19, z: -14, scale: 2.0 },
  ],
  /** Jetty-end lantern, relative to the jetty origin along its length. */
  jettyLantern: { along: 5.5, side: 1.1, scale: 1.8 },
  rocks: [
    { x: -13, z: 13, s: 0.9, r: 0.2 },
    { x: -15.5, z: -2, s: 1.1, r: 1.7 },
    { x: -12, z: -20, s: 1.3, r: 3.1 },
    { x: -18, z: -32, s: 1.6, r: 0.8 },
  ],
  shrubs: [
    { x: -25, z: 6, s: 1.4, r: 0.4 },
    { x: -28, z: -12, s: 1.7, r: 2.4 },
    { x: -17, z: 16, s: 1.1, r: 4.0 },
  ],
  crag: { x: 125, z: -270, scale: 11, rotation: -0.9 },
  floating: { xRange: [-8, 26] as [number, number], zRange: [-150, 10] as [number, number] },
  petals: new Box3(new Vector3(-32, 0, -34), new Vector3(22, 15, 18)),
};

/** What the hero has already loaded, for the sakura world to reuse instead of fetching again. */
export interface HeroResources {
  renderer: WebGLRenderer;
  gltf: GLTFLoader;
  /** Pre-filtered environment maps: dawn (day) and the night sky. */
  dayPm: Texture;
  nightPm: Texture;
  sky: { day: { texture: Texture; crop: SkyCrop }; night: { texture: Texture; crop: SkyCrop } };
  sunDirection: Vector3;
  moonDirection: Vector3;
  sunLightDirection: Vector3;
  /** The blossom tree (the same model the hero uses on the shore). */
  tree: Object3D;
  /** The wooden hanging lantern. */
  lantern: Object3D;
  grass: GroundTextures;
}

export interface HeroScene {
  /** Loaded assets the sakura world reuses. */
  readonly resources: HeroResources;
  /** Draw one frame. `seconds` is scene time (frozen with reduced motion). */
  render(deltaSeconds: number, seconds: number): void;
  setSize(width: number, height: number): void;
  /** Move the camera a little towards the pointer, -1..1 on each axis. */
  setPointer(x: number, y: number): void;
  applySettings(settings: TierSettings): void;
  /**
   * Draw the picture at this fraction of its usual size, stretched to fit (renderscale.ts).
   * The caller sets the sizes again afterwards, and compiles before the next frame.
   */
  setRenderScale(scale: number): void;
  readonly renderScale: number;
  /**
   * Compiles the shaders the current settings need, in the background (see compileFrame).
   * After applySettings changes them (shadows off, say), drawing before this resolves
   * would compile them all on the main thread, freezing the page for a second or more.
   */
  compile(): Promise<unknown>;
  /**
   * A click or tap on the scene at normalised device coordinates (-1..1).
   * Releases a floating lantern or startles the koi (easter eggs); returns what was hit.
   */
  click(x: number, y: number): 'lantern' | 'koi' | null;
  /** The hanami easter egg: a gust of petals across the lake. */
  hanami(): void;
  readonly renderer: WebGLRenderer;
  dispose(): void;
}

function loadTexture(loader: TextureLoader, url: string): Promise<Texture> {
  return loader.loadAsync(url);
}

async function loadGround(loader: TextureLoader, name: string): Promise<GroundTextures> {
  const [diff, normal, arm] = await Promise.all(
    ['diff', 'nor_gl', 'arm'].map((m) => loadTexture(loader, `${BASE}/textures/${name}_${m}.webp`)),
  );
  return { diff, normal, arm };
}

/** Every lit material in an object, once each. */
function materialsOf(root: Object3D): Material[] {
  const set = new Set<Material>();
  root.traverse((o) => {
    const m = (o as Mesh).material;
    if (!m) return;
    for (const x of Array.isArray(m) ? m : [m]) set.add(x);
  });
  return [...set];
}

export async function createHeroScene(
  canvas: HTMLCanvasElement,
  seam: IUniform<number>,
  /** The tier's settings once main.ts has chosen it; null if the device needs the stills. */
  plan: Promise<TierSettings | null>,
  /** The canvas's context (opened with HERO_GL_ATTRIBUTES once the stills are up). */
  contextReady: Promise<WebGL2RenderingContext | null>,
): Promise<HeroScene> {
  const shared = createSharedUniforms(seam);
  const debug = new URLSearchParams(location.search).has('debug');
  const t0 = performance.now();
  const timing: string[] = [];
  if (debug) Object.assign(window, { heroTiming: timing });
  const mark = (label: string) => { if (debug) timing.push(`${label} at ${Math.round(performance.now() - t0)} ms`); };

  // The world reuses this GLTF loader, including its manager for nested resources.
  const manager = new LoadingManager().setURLModifier(versioned);
  const textures = new TextureLoader(manager);
  const hdr = new HDRLoader(manager);
  const gltf = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);

  // Nothing is downloaded until the tier is chosen (main.ts): a device that turns out to
  // need the stills (no WebGL2, a software renderer) downloads none of the 3D.
  const settings = await plan;
  if (!settings) throw STILLS;
  // The name first: its fonts in and its ink show begun before the megabytes start.
  await nameReady();
  mark('name ready');

  const skyInfo = fetch(versioned(`${BASE}/sky/sky.json`))
    .then((r) => r.json() as Promise<{ day: SkyCrop; night: SkyCrop }>);
  const assets = Promise.all([
      skyInfo,
      loadTexture(textures, `${BASE}/sky/day.jpg`),
      loadTexture(textures, `${BASE}/sky/night.jpg`),
      hdr.loadAsync(`${BASE}/sky/day_env.hdr`).then(prepareHdr),
      hdr.loadAsync(`${BASE}/sky/night_env.hdr`).then(prepareHdr),
      loadGround(textures, 'rocky_terrain_02'),
      loadGround(textures, 'aerial_grass_rock'),
      gltf.loadAsync(modelUrl('jacaranda_tree', settings)),
      gltf.loadAsync(modelUrl('modular_wooden_pier', settings)),
      gltf.loadAsync(modelUrl('wooden_lantern_01', settings)),
      gltf.loadAsync(modelUrl('rock_moss_set_01', settings)),
      gltf.loadAsync(modelUrl('shrub_02', settings)),
      gltf.loadAsync(modelUrl('mountainside', settings)),
    ]);

  // The renderer is made while the downloads above run, once the stills are up.
  const context = await contextReady;
  // (No context after all, e.g. WebGL turned off for pages but not for workers: the stills.)
  if (!context) throw STILLS;
  const renderer = new WebGLRenderer({
    canvas,
    context: context ?? undefined,
    antialias: false,
    powerPreference: 'high-performance',
    stencil: false,
    depth: true,
  });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NoToneMapping; // tone mapping happens in post
  renderer.shadowMap.type = PCFShadowMap;
  prepareDayNightChunks(ShaderChunk as unknown as Record<string, string>);
  mark('renderer ready');

  const [crops, dayTex, nightTex, dayEnv, nightEnv, rock, grass, tree, pier, lantern, rocks, shrub, crag] = await assets;
  mark('assets loaded');
  const scene = new Scene();
  const camera = new PerspectiveCamera(LAYOUT.camera.fov, 1, 0.5, 4000);
  camera.position.copy(LAYOUT.camera.position);
  camera.lookAt(LAYOUT.camera.target);

  const night = createNightEnvironment();
  night.intensity.value = 0.12;

  // Sky, sun and moon. The sun's light is raised a little above the sun in the
  // sky so the low light still models the shore instead of grazing it.
  const sunDir = lightDirection(crops.day);
  const moonDir = lightDirection(crops.night);
  const sunLightDir = lightDirection({ ...crops.day, sunElevation: Math.max(crops.day.sunElevation, 11) });
  const hazeDay = new Color(1.0, 0.64, 0.42);
  const hazeNight = new Color(0.06, 0.04, 0.08);
  scene.add(createSky({ shared, day: { texture: dayTex, crop: crops.day }, night: { texture: nightTex, crop: crops.night }, hazeDay, hazeNight }));

  // Light 0 must be the sun and light 1 the moon (see lighting.ts). Three.js puts
  // shadow-casting lights first, and only the sun casts shadows.
  const focus = new Vector3(-12, 0, -6);
  const sun = new DirectionalLight(new Color(1.0, 0.72, 0.48), 3.2);
  sun.position.copy(focus).addScaledVector(sunLightDir, 150);
  sun.target.position.copy(focus);
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 30, bottom: -30, near: 60, far: 260 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  const moon = new DirectionalLight(new Color(0.55, 0.62, 1.0), 0.22);
  moon.position.copy(focus).addScaledVector(moonDir, 150);
  moon.target.position.copy(focus);
  scene.add(sun, sun.target, moon, moon.target);

  // Ground and mountains.
  const terrain = createTerrain(rock, grass);
  scene.add(terrain.group);
  terrain.group.updateMatrixWorld(true);
  const ground = new Raycaster();
  const down = new Vector3(0, -1, 0);
  const heightAt = (x: number, z: number) => {
    ground.set(new Vector3(x, 100, z), down);
    const hit = ground.intersectObjects(terrain.group.children, false)[0];
    return hit ? hit.point.y : 0;
  };

  const place = (source: Object3D, x: number, z: number, scale: number, rotation: number, sink = 0.05) => {
    const o = source.clone();
    o.scale.setScalar(scale);
    o.rotation.y = rotation;
    o.position.set(x, heightAt(x, z) - sink * scale, z);
    scene.add(o);
    return o;
  };

  const cherry = place(tree.scene, LAYOUT.tree.x, LAYOUT.tree.z, LAYOUT.tree.scale, LAYOUT.tree.rotation, 0.1);
  const jetty = pier.scene.clone();
  jetty.rotation.y = LAYOUT.jetty.rotation;
  jetty.position.set(LAYOUT.jetty.x, LAYOUT.jetty.y, LAYOUT.jetty.z);
  scene.add(jetty);
  for (const r of LAYOUT.rocks) place(rocks.scene, r.x, r.z, r.s, r.r, 0.25);
  for (const s of LAYOUT.shrubs) place(shrub.scene, s.x, s.z, s.s, s.r, 0.02);
  const cragObj = crag.scene.clone();
  cragObj.scale.setScalar(LAYOUT.crag.scale);
  cragObj.rotation.y = LAYOUT.crag.rotation;
  cragObj.position.set(LAYOUT.crag.x, -2, LAYOUT.crag.z);
  scene.add(cragObj);

  // Standing lanterns, each with a warm light at its glass.
  const lights: PointLight[] = [];
  const glass = makeGlassGlow(lantern.scene);
  const addLantern = (x: number, y: number, z: number, scale: number) => {
    const o = lantern.scene.clone();
    o.scale.setScalar(scale);
    o.position.set(x, y, z);
    scene.add(o);
    const light = lanternLight(new Vector3(x, y + 0.3 * scale, z), 7, 16);
    lights.push(light);
    scene.add(light);
  };
  for (const l of LAYOUT.shoreLanterns) addLantern(l.x, heightAt(l.x, l.z) - 0.05, l.z, l.scale);
  {
    // Find the deck height at the jetty's end from the model itself.
    jetty.updateMatrixWorld(true);
    const along = new Vector3(Math.sin(LAYOUT.jetty.rotation), 0, Math.cos(LAYOUT.jetty.rotation));
    const side = new Vector3(along.z, 0, -along.x);
    const spot = jetty.position.clone().addScaledVector(along, LAYOUT.jettyLantern.along).addScaledVector(side, LAYOUT.jettyLantern.side);
    ground.set(new Vector3(spot.x, 50, spot.z), down);
    const deck = ground.intersectObject(jetty, true)[0]?.point.y ?? 0.6;
    addLantern(spot.x, deck, spot.z, LAYOUT.jettyLantern.scale);
  }

  const floating = createFloatingLanterns({ count: 44, ...LAYOUT.floating });
  scene.add(floating.group);
  const koi = createKoi(LAYOUT.floating);
  scene.add(koi.group);
  // A few floating lanterns also light the water around them.
  for (let i = 0; i < 3; i++) {
    const light = lanternLight(new Vector3(2 + i * 6, 0.5, -6 - i * 14), 3, 10);
    lights.push(light);
    scene.add(light);
  }

  // Make every lit material blend day and night.
  const emissive = new Set<Material>([floating.paper, ...glass]);
  const lit = new Set<Material>([...terrain.materials, floating.wood, floating.paper]);
  for (const root of [cherry, jetty, cragObj, lantern.scene, rocks.scene, shrub.scene]) {
    for (const m of materialsOf(root)) lit.add(m);
  }
  for (const m of lit) {
    if (!(m as MeshStandardMaterial).isMeshStandardMaterial) continue;
    applyDayNight(m, shared, night, { emissiveNight: emissive.has(m) });
  }

  // Casting and receiving shadows on the near shore only.
  for (const o of [cherry, jetty]) o.traverse((c) => { c.castShadow = true; c.receiveShadow = true; });

  mark('scene built');
  const water = createWater({ shared, reflectionScale: settings.reflectionScale, sunDirection: sunDir, moonDirection: moonDir });
  scene.add(water.mesh);

  const petals = createPetals({ uniforms: shared, count: 900, bounds: LAYOUT.petals });
  scene.add(petals.object);

  const post = createPost({
    renderer, scene, camera, shared,
    sunDirection: sunDir, moonDirection: moonDir,
    volumetric: settings.volumetricFog,
    bloom: settings.bloom,
    multisampling: settings.shadows ? 4 : 0,
  });

  let current = settings;
  let renderScale = 1;
  const size = new Vector2();
  const pointer = new Vector2();
  const eased = new Vector2();
  const lookAt = LAYOUT.camera.target.clone();

  function applySettings(next: TierSettings) {
    current = next;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, next.maxPixelRatio) * renderScale);
    renderer.shadowMap.enabled = next.shadows;
    sun.castShadow = next.shadows;
    petals.setCount(next.petals);
    post.composer.multisampling = next.shadows ? 4 : 0;
    const defines = post.atmosphere.defines;
    if (next.volumetricFog !== defines.has('VOLUMETRIC')) {
      if (next.volumetricFog) defines.set('VOLUMETRIC', '1');
      else defines.delete('VOLUMETRIC');
      // Effect.setChanged is protected in the typings; it rebuilds the pass shader.
      (post.atmosphere as unknown as { setChanged(): void }).setChanged();
    }
    // Shadow maps are compiled into materials, so they need rebuilding when toggled.
    for (const m of lit) m.needsUpdate = true;
    resize(size.x || 1, size.y || 1);
  }

  function resize(width: number, height: number) {
    size.set(width, height);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // Keep the lake's framing on tall phone screens by widening the view.
    camera.fov = width / height < 1 ? LAYOUT.camera.fov * 1.45 : LAYOUT.camera.fov;
    camera.updateProjectionMatrix();
    post.setSize(width, height);
    const px = renderer.getDrawingBufferSize(new Vector2());
    shared.uResolution.value.copy(px);
    water.setSize(px.x, px.y, current.reflectionScale);
  }

  // Everything above only builds objects in memory. From here on the graphics card works
  // hard (environment maps, shaders, the first frame's textures), which makes the ink show
  // stutter on a weak card: the lighter tier waits for the show to end first, and lets its
  // last frame reach the screen (see TierSettings.afterInk).
  if (settings.afterInk) {
    await inkSettled();
    await new Promise<void>((done) => requestAnimationFrame(() => setTimeout(done, 0)));
  }
  mark('ink settled');
  // Image-based light: dawn for day, the night sky for night, blended per pixel.
  const pmrem = new PMREMGenerator(renderer);
  dayEnv.mapping = nightEnv.mapping = EquirectangularReflectionMapping;
  const dayPm = pmrem.fromEquirectangular(dayEnv).texture;
  const nightPm = pmrem.fromEquirectangular(nightEnv).texture;
  dayEnv.dispose();
  nightEnv.dispose();
  pmrem.dispose();
  scene.environment = dayPm;
  scene.environmentIntensity = 0.55;
  night.map.value = nightPm;

  applySettings(settings);
  // Compile every shader now, so the first seconds on screen don't stutter.
  mark('settings applied');
  await compileFrame(renderer, post.composer, scene, camera);
  mark('shaders compiled');
  // Inspect the scene from the console with ?debug.

  const picker = new Raycaster();
  const pickAt = new Vector2();
  let lastSeconds = 0;

  const api: HeroScene = {
    renderer,
    resources: {
      renderer, gltf, dayPm, nightPm,
      sky: { day: { texture: dayTex, crop: crops.day }, night: { texture: nightTex, crop: crops.night } },
      sunDirection: sunDir, moonDirection: moonDir, sunLightDirection: sunLightDir,
      tree: tree.scene, lantern: lantern.scene, grass,
    },
    setSize: resize,
    setPointer(x, y) {
      pointer.set(x, y);
    },
    applySettings,
    get renderScale() { return renderScale; },
    setRenderScale(scale) {
      renderScale = scale;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, current.maxPixelRatio) * scale);
      post.setScaled(scale < 1);
      resize(size.x || 1, size.y || 1);
    },
    compile: () => compileFrame(renderer, post.composer, scene, camera),
    hanami() {
      petals.gust(lastSeconds);
    },
    click(x, y) {
      picker.setFromCamera(pickAt.set(x, y), camera);
      const index = floating.pick(picker.ray);
      if (index >= 0) {
        floating.release(index, lastSeconds);
        return 'lantern';
      }
      if (koi.pick(picker.ray)) {
        koi.splash(lastSeconds);
        return 'koi';
      }
      return null;
    },
    render(delta, seconds) {
      lastSeconds = seconds;
      shared.uTime.value = seconds;
      petals.update(seconds);
      floating.update(seconds);
      koi.update(seconds);
      for (let i = 0; i < lights.length; i++) lights[i].intensity = (i < 3 ? 7 : 3) * flicker(seconds, i * 1.7);

      // A slow drift, plus a little parallax towards the pointer.
      eased.lerp(pointer, Math.min(1, delta * 1.5));
      camera.position.set(
        LAYOUT.camera.position.x + Math.sin(seconds * 0.06) * 0.8 + eased.x * 0.9,
        LAYOUT.camera.position.y + Math.sin(seconds * 0.045) * 0.12 + eased.y * 0.25,
        LAYOUT.camera.position.z + Math.sin(seconds * 0.035) * 0.6,
      );
      camera.lookAt(lookAt);
      post.render(delta);
    },
    dispose() {
      post.dispose();
      water.dispose();
      petals.dispose();
      floating.dispose();
      koi.dispose();
      dayPm.dispose();
      nightPm.dispose();
      renderer.dispose();
    },
  };
  // Inspect the scene from the console with ?debug.
  if (debug) Object.assign(window, { hero: { scene, camera, renderer, post, LAYOUT, night, shared, api } });
  return api;
}
