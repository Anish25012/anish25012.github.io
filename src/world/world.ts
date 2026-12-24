import {
  Box3,
  Color,
  DirectionalLight,
  DoubleSide,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  LinearMipmapLinearFilter,
  type Material,
  MathUtils,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Quaternion,
  RepeatWrapping,
  Scene,
  ShaderMaterial,
  type Texture,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  type IUniform,
} from 'three';
import { DAYNIGHT_FUNCTIONS, DAYNIGHT_UNIFORMS } from '../hero/glsl';
import { flicker, lanternLight, makeGlassGlow } from '../hero/lanterns';
import { applyDayNight, createNightEnvironment } from '../hero/lighting';
import { modelUrl, type TierSettings } from '../hero/quality';
import type { HeroResources } from '../hero/scene';
import { createSky } from '../hero/sky';
import { seamFor } from '../hero/types';
import { createSharedUniforms } from '../hero/uniforms';
import { addBlossom } from './blossom';
import { createFireflies } from './fireflies';
import { createWorldPost } from './post';
import { createTextMask } from './glsl';
import { createWorldPetals } from './petals';
import { STATIONS, type Station, viewAt, type WorldView } from './path';
import { createWayLantern } from './waylantern';
import { createEmaRack, createTorii } from './torii';
import { createPaperCrane } from './crane';
import { createSamplePapers, PAPER_COUNT } from './papers';
import { createSoundRibbon } from './ribbon';
import { createLanternRow, createStreamers, STREAMER_COUNT } from './streamers';
import { bindCutout } from './cutout';
import { compileFrame, compileScene } from '../hero/warmup';

/**
 * The sakura world the hero slices open onto: a grove you travel through as the
 * page scrolls, with one great old tree as its centrepiece.
 *
 * It shares the hero's renderer and its already-loaded sky, light and tree, but is
 * its own scene with its own seam, so day and night can sweep across it on their own.
 * Trees near the camera are real (instanced) meshes; the rest are flat cut-outs
 * rendered from the same tree at start-up, lit for day and for night.
 */
export type TransitionKind = 'crane' | 'ribbon' | 'papers' | 'streamers';

export interface World {
  readonly camera: PerspectiveCamera;
  render(deltaSeconds: number, seconds: number): void;
  setSize(width: number, height: number): void;
  /** Where along the path the camera is (see path.ts). */
  setView(view: WorldView): void;
  /** The opening dolly: 0 starts high and further back, 1 is the normal view. */
  setIntro(amount: number): void;
  /** How far a project's lantern has lit and opened, 0..1 (index 0 = the first project). */
  setPlace(index: number, open: number): void;
  /**
   * Where a stop's HTML stands in the grove (world space), for path station 1..5: a
   * project's folding screen stands on the open side of the path, the skills' plaques
   * hang on the ema rack, the contact slips hang under the torii. `side` is +1 when the
   * open side is on the camera's right (the title then goes on the left, by the tree).
   */
  anchor(station: number): { point: Vector3; side: 1 | -1 } | null;
  /** A world point on screen this frame, in CSS pixels; `ahead` is false behind the camera. */
  project(point: Vector3): { x: number; y: number; ahead: boolean };
  /** Pointer in normalised device coordinates, or null when it leaves. */
  setPointer(x: number, y: number): void;
  clearPointer(): void;
  /** Page scroll speed in viewport heights per second; fast scrolling swirls the petals. */
  setScrollSpeed(speed: number): void;
  /** Sweep to day or night (or jump there with animate false). */
  setMode(mode: 'day' | 'night', animate: boolean): void;
  /** A click or tap: shakes a tree if one is hit. Returns true if it was. */
  click(x: number, y: number): boolean;
  /** A short storm of blossom. */
  hanami(): void;
  /** Compile every material's shaders now (called while the hero still shows). */
  precompile(): void;
  /**
   * The same warm-up one stop at a time (`station` 0 .. stationCount - 1), one per frame,
   * so it never stalls the hero for long. Returns false once there are no stops left.
   */
  precompileStation(station: number): boolean;
  /**
   * A transition's companion between two stops, starting from the stop at `fromStation`:
   * - 'crane' (Stealth → Aurora): the removal letter lifts off the book, folds into a
   *   paper crane and leads the camera down the path;
   * - 'ribbon' (Aurora → Java): a ribbon of sound waves streams out of the book and down
   *   the path beneath the camera, the petals pulsing to its beat;
   * - 'papers' (Java → skills): marked sample papers blow out like petals and settle on
   *   the ema rack;
   * - 'streamers' (skills → contact): the plaques' paper ribbons stream to the torii,
   *   and the lanterns beside the path light one by one.
   * Then drive it with setTransition(0..1); null ends it (a quick fade).
   */
  beginTransition(kind: TransitionKind, fromStation: number): void;
  setTransition(progress: number | null): void;
  /** Screen areas (CSS pixels, viewport coordinates) holding text: petals and fireflies keep out. */
  setTextRects(rects: { left: number; top: number; right: number; bottom: number }[]): void;
  /** Gather the fireflies into 灯 near this point (night only). */
  gather(x: number, y: number): void;
  applySettings(settings: TierSettings): void;
  /**
   * Compiles the shaders the current settings need, in the background (see compileFrame).
   * After applySettings changes them (shadows off, say), drawing before this resolves
   * would compile them all on the main thread, freezing the page for a second or more.
   */
  compile(): Promise<unknown>;
  dispose(): void;
}

export interface WorldOptions {
  /** Detail: how many trees are drawn as real meshes at once. */
  nearTrees: number;
  /**
   * Recording only (scripts/record): room for this many real trees, and a tree that has
   * once been drawn as a real mesh stays one. Live, a tree changes from its cut-out to
   * its mesh as the camera comes near, which shows as a small jump in a recording that
   * can afford to draw them all.
   */
  keepTrees?: number;
  fireflies: number;
  reducedMotion: () => boolean;
  /** Development only: post effects to leave out. */
  postOff?: string[];
}


/** Seeded so the grove is the same on every visit. */
function random(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface TreeSpot {
  position: Vector3;
  scale: number;
  rotation: number;
  /** 0 = buds, 1 = full bloom, 2 = petals falling. */
  bloom: number;
}

/** The grove: trees either side of the path, thinning with distance from it. */
function planGrove(): TreeSpot[] {
  const rand = random(19);
  const spots: TreeSpot[] = [];
  for (let z = 14; z > -240; z -= 7.5) {
    for (const side of [-1, 1]) {
      const rows = 1 + Math.floor(rand() * 2);
      for (let r = 0; r < rows; r++) {
        const x = side * (7.5 + r * 9 + rand() * 6);
        spots.push({
          position: new Vector3(x, 0, z + (rand() - 0.5) * 5),
          scale: 0.75 + rand() * 0.45,
          rotation: rand() * Math.PI * 2,
          bloom: 1,
        });
      }
    }
  }
  // Each project's own tree stands close to the path at its station.
  for (const s of STATIONS) {
    if (s.tree) spots.push({ position: s.tree.position.clone(), scale: s.tree.scale, rotation: s.tree.rotation, bloom: s.tree.bloom });
  }
  return spots;
}

/** The jacaranda's own flower panicles (in its branch texture) turn from lilac to blossom pink. */
function unpurple(material: MeshStandardMaterial): void {
  const twigs = /branches/.test(material.name);
  if (twigs) material.envMapIntensity = 0.4;
  const previous = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      {
        vec3 c = diffuseColor.rgb;
        float purple = smoothstep(0.0, 0.06, c.b - max(c.g, c.r * 0.8));
        float v = max(c.r, c.b);
        diffuseColor.rgb = mix(c, vec3(v * 1.15, v * 0.9, v * 0.97), purple);
        ${twigs ? '// Fine twigs read dark among the blossom, not as bright slashes.\n        diffuseColor.rgb *= 0.45;' : ''}
      }`);
  };
  const key = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => `${key()}|unpurple${twigs ? "-twigs" : ""}`;
}

/** Adds per-instance bloom (thins the blossom for buds and for falling) to a leaf material. */
function withBloom(material: MeshStandardMaterial): void {
  const previous = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aBloom;\nattribute float aCard;\nvarying float vBloom;\nvarying float vCard;\nvarying float vTree;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBloom = aBloom;\nvCard = aCard;\nvTree = 0.5;\n#ifdef USE_INSTANCING\nvTree = fract(sin(dot(instanceMatrix[3].xz, vec2(12.99, 78.23))) * 43758.55);\n#endif');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vBloom;\nvarying float vCard;\nvarying float vTree;')
      .replace('#include <alphatest_fragment>', `#include <alphatest_fragment>
      {
        // Buds: sparse, deep rose. Falling: sparse, pale. Thinned per flower card, so it
        // reads as fewer flowers rather than holes.
        float density = vBloom < 1.0 ? mix(0.28, 1.0, vBloom) : mix(1.0, 0.45, vBloom - 1.0);
        if (vCard > density) discard;
        // Each tree a shade of its own: some whiter, some pinker.
        diffuseColor.rgb *= mix(vec3(1.0, 0.93, 0.96), vec3(0.98, 1.0, 1.02), vTree);
        diffuseColor.rgb *= vBloom < 1.0 ? mix(vec3(0.75, 0.42, 0.5), vec3(1.0), vBloom) : mix(vec3(1.0), vec3(1.08, 1.04, 1.05), vBloom - 1.0);
      }`);
  };
  const key = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => `${key()}|bloom`;
}

interface TreeParts {
  meshes: InstancedMesh[];
  /** Local transform of each part inside the tree model. */
  local: Matrix4[];
  bloom: InstancedBufferAttribute;
}

/** One InstancedMesh per part of the tree model (trunk, branches, blossom). */
function instanceTree(source: Object3D, count: number, materials: Map<Material, Material>): TreeParts {
  source.updateMatrixWorld(true);
  const meshes: InstancedMesh[] = [];
  const local: Matrix4[] = [];
  const bloom = new InstancedBufferAttribute(new Float32Array(count).fill(1), 1);
  source.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    const material = materials.get(mesh.material as Material) ?? (mesh.material as Material);
    const geometry = mesh.geometry.clone();
    geometry.setAttribute('aBloom', bloom);
    const instanced = new InstancedMesh(geometry, material, count);
    instanced.count = 0;
    instanced.frustumCulled = false;
    meshes.push(instanced);
    local.push(mesh.matrixWorld.clone());
  });
  return { meshes, local, bloom };
}

/** Day and night cut-outs of the tree, for the far grove. */
async function renderCutouts(
  renderer: HeroResources['renderer'],
  tree: Object3D,
  shared: ReturnType<typeof createSharedUniforms>,
  scene: Scene,
): Promise<{ day: Texture; night: Texture; aspect: number; height: number; base: number; targets: WebGLRenderTarget[] }> {
  const box = new Box3().setFromObject(tree);
  const size = box.getSize(new Vector3());
  const width = Math.max(size.x, size.z);
  const camera = new OrthographicCamera(-width / 2, width / 2, size.y, 0, -100, 100);
  camera.position.set(box.getCenter(new Vector3()).x, box.min.y, 0);
  camera.lookAt(camera.position.x, box.min.y, -1);
  const targets = [0, 1].map(() => new WebGLRenderTarget(512, Math.round((512 * size.y) / width), { samples: 4, generateMipmaps: true, minFilter: LinearMipmapLinearFilter }));
  const previous = { target: renderer.getRenderTarget(), seam: shared.uSeam.value, res: shared.uResolution.value.clone(), background: scene.background };
  const holder = new Group();
  holder.add(tree);
  scene.add(holder);
  const hidden: Object3D[] = [];
  scene.children.forEach((c) => {
    if (c !== holder && c.visible && !(c as DirectionalLight).isLight) {
      c.visible = false;
      hidden.push(c);
    }
  });
  scene.background = null;
  // The tree's shaders for this camera and target, compiled in the background first
  // (the hero is showing meanwhile): drawn straight away, they blocked it for ~0.4 s.
  bindCutout(renderer, targets[0]);
  const compiled = compileScene(renderer, scene, camera);
  renderer.setRenderTarget(previous.target);
  await compiled;
  renderer.setClearColor(0x000000, 0);
  ['day', 'night'].forEach((mode, i) => {
    shared.uSeam.value = seamFor(mode as 'day' | 'night');
    shared.uResolution.value.set(targets[i].width, targets[i].height);
    bindCutout(renderer, targets[i]);
    renderer.clear();
    renderer.render(scene, camera);
  });
  renderer.setRenderTarget(previous.target);
  shared.uSeam.value = previous.seam;
  shared.uResolution.value.copy(previous.res);
  scene.background = previous.background;
  hidden.forEach((c) => (c.visible = true));
  scene.remove(holder);
  return { day: targets[0].texture, night: targets[1].texture, aspect: width / size.y, height: size.y, base: box.min.y, targets };
}

const cutoutVertex = /* glsl */ `
attribute vec4 aSpot; // x, z, scale, flip
uniform float uHeight;
uniform float uAspect;
varying vec2 vUv;
void main() {
  vUv = vec2(aSpot.w > 0.0 ? uv.x : 1.0 - uv.x, uv.y);
  vec3 base = vec3(aSpot.x, 0.0, aSpot.y);
  // Turn to face the camera around the vertical axis only, like a cut-out standing up.
  vec3 toCam = cameraPosition - base;
  vec3 right = normalize(vec3(toCam.z, 0.0, -toCam.x));
  vec3 p = base + right * (position.x * uHeight * uAspect * aSpot.z) + vec3(0.0, position.y * uHeight * aSpot.z, 0.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;

const cutoutFragment = /* glsl */ `
${DAYNIGHT_UNIFORMS}
${DAYNIGHT_FUNCTIONS}
uniform sampler2D uDay;
uniform sampler2D uNight;
varying vec2 vUv;
void main() {
  vec4 day = texture2D(uDay, vUv);
  vec4 night = texture2D(uNight, vUv);
  vec4 c = mix(day, night, nightFactor(gl_FragCoord.xy));
  if (c.a < 0.5) discard;
  gl_FragColor = vec4(c.rgb / max(c.a, 0.001), 1.0);
}
`;

export async function createWorld(res: HeroResources, settings: TierSettings, options: WorldOptions): Promise<World> {
  const { renderer } = res;
  const seam: IUniform<number> = { value: seamFor('day') };
  const shared = createSharedUniforms(seam);
  /** The full tier: MSAA with alpha-to-coverage, light shafts, depth of field, mist. */
  const full = settings.volumetricFog;
  const mask = createTextMask();
  /** 1 by day, 0 by night: sunlight glowing through the blossom. */
  const sunlight = { value: 1 };
  const dayAmount = () => (seam.value - seamFor('night')) / (seamFor('day') - seamFor('night'));
  const scene = new Scene();
  const camera = new PerspectiveCamera(46, 1, 0.3, 3000);

  scene.environment = res.dayPm;
  scene.environmentIntensity = 0.6;
  const night = createNightEnvironment();
  night.map.value = res.nightPm;
  night.intensity.value = 0.16;

  const hazeDay = new Color(1.0, 0.7, 0.55);
  const hazeNight = new Color(0.05, 0.04, 0.08);
  scene.add(createSky({ shared, day: res.sky.day, night: res.sky.night, hazeDay, hazeNight }));

  // Light 0 is the sun and light 1 the moon (see hero/lighting.ts).
  const sun = new DirectionalLight(new Color(1.0, 0.8, 0.6), 2.6);
  sun.position.copy(res.sunLightDirection).multiplyScalar(150);
  const moon = new DirectionalLight(new Color(0.6, 0.68, 1.0), 0.35);
  moon.position.copy(res.moonDirection).multiplyScalar(150).setY(Math.max(40, res.moonDirection.y * 150));
  scene.add(sun, sun.target, moon, moon.target);

  // Every material in the world gets the world's own day/night blend.
  const materials = new Map<Material, Material>();
  const lit = (m: Material, emissiveNight = false) => {
    if (materials.has(m)) return materials.get(m)!;
    // Materials made for the world (the blossom) are patched in place, keeping their own patch.
    if (m.userData.world) {
      applyDayNight(m, shared, night, { emissiveNight });
      materials.set(m, m);
      return m;
    }
    const copy = m.clone();
    if ((copy as MeshStandardMaterial).isMeshStandardMaterial) applyDayNight(copy, shared, night, { emissiveNight });
    materials.set(m, copy);
    return copy;
  };
  const relight = (root: Object3D, emissive: Set<Material> = new Set()) => {
    root.traverse((o) => {
      const mesh = o as Mesh;
      if (mesh.isMesh) mesh.material = lit(mesh.material as Material, emissive.has(mesh.material as Material));
    });
  };

  // Ground: grass, warmed and dusted pink by fallen blossom.
  const grass = [res.grass.diff, res.grass.normal, res.grass.arm].map((t) => {
    const c = t.clone();
    c.wrapS = c.wrapT = RepeatWrapping;
    c.repeat.set(90, 90);
    c.needsUpdate = true;
    return c;
  });
  const groundMaterial = new MeshStandardMaterial({
    map: grass[0], normalMap: grass[1], roughnessMap: grass[2], aoMap: grass[2],
    color: new Color(0.62, 0.92, 0.45), roughness: 1, normalScale: new Vector2(0.8, 0.8),
  });
  groundMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.uPath = { value: STATIONS.map((s) => new Vector2(s.camera.z, s.camera.x)) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGround;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvGround = (modelMatrix * vec4(transformed, 1.0)).xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
      varying vec2 vGround;
      uniform vec2 uPath[${STATIONS.length}];
      float groundHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float groundNoise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(groundHash(i), groundHash(i + vec2(1, 0)), f.x), mix(groundHash(i + vec2(0, 1)), groundHash(i + vec2(1, 1)), f.x), f.y);
      }
      // The path's middle at this depth: follows the camera stations.
      float pathX(float z) {
        if (z > uPath[0].x) return uPath[0].y;
        for (int i = 0; i < ${STATIONS.length - 1}; i++) {
          if (z <= uPath[i].x && z > uPath[i + 1].x) {
            float k = (uPath[i].x - z) / (uPath[i].x - uPath[i + 1].x);
            return mix(uPath[i].y, uPath[i + 1].y, k * k * (3.0 - 2.0 * k));
          }
        }
        return uPath[${STATIONS.length - 1}].y;
      }
      // Fallen petals: small pale ovals scattered on a grid, one chance per cell.
      float petalsAt(vec2 p, float scale, float density) {
        vec2 q = p * scale;
        vec2 cell = floor(q);
        float h = groundHash(cell);
        if (h > density) return 0.0;
        float a = groundHash(cell + 7.3) * 6.2832;
        vec2 f = fract(q) - 0.5 - (vec2(groundHash(cell + 1.7), groundHash(cell + 3.1)) - 0.5) * 0.5;
        f = mat2(cos(a), -sin(a), sin(a), cos(a)) * f;
        return 1.0 - smoothstep(0.75, 1.0, length(f / vec2(0.2, 0.13)));
      }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
      {
        float wobble = groundNoise(vGround * 0.35) * 1.2 + groundNoise(vGround * 2.1) * 0.35;
        float off = abs(vGround.x - pathX(vGround.y));
        float path = 1.0 - smoothstep(1.2, 2.3, off + wobble * 0.6 - 0.4);
        vec3 sand = vec3(0.62, 0.48, 0.34) * (0.85 + 0.3 * groundNoise(vGround * 3.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, sand, path * 0.92);
        // Petals lie thickest under the trees, thinner on the path, and drift in patches.
        float under = smoothstep(3.0, 7.0, off);
        float patches = smoothstep(0.25, 0.8, groundNoise(vGround * 0.18 + 4.0));
        float density = 0.18 + 0.4 * under * (0.5 + patches) + 0.12 * patches;
        float petals = max(max(petalsAt(vGround, 2.2, density), petalsAt(vGround + 17.0, 3.4, density)), petalsAt(vGround + 41.0, 5.0, density));
        vec3 petal = mix(vec3(0.98, 0.72, 0.8), vec3(1.0, 0.9, 0.93), groundHash(floor(vGround * 3.4)));
        diffuseColor.rgb = mix(diffuseColor.rgb, petal, petals);
        // A soft pink haze of tiny far-off petals under the trees.
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.68, 0.74), (0.2 + 0.25 * patches) * under);
      }`);
  };
  groundMaterial.customProgramCacheKey = () => 'world-ground';
  applyDayNight(groundMaterial, shared, night);
  const ground = new Mesh(new PlaneGeometry(700, 700).rotateX(-Math.PI / 2), groundMaterial);
  ground.position.z = -100;
  ground.receiveShadow = true;
  scene.add(ground);

  // The great old tree.
  const ancientGltf = await res.gltf.loadAsync(modelUrl('island_tree_02', settings));
  const ancient = ancientGltf.scene;
  addBlossom(ancient, { count: 24000, size: 0.32, spread: 0.45, seed: 3, sunlight, sunDirection: res.sunLightDirection, time: shared.uTime, antialias: full });
  relight(ancient);
  {
    const box = new Box3().setFromObject(ancient);
    const scale = 15 / box.getSize(new Vector3()).y;
    ancient.scale.setScalar(scale);
    const s = STATIONS[0].tree!;
    ancient.position.set(s.position.x, -0.15, s.position.z);
    ancient.rotation.y = s.rotation;
  }
  ancient.traverse((o) => { o.castShadow = true; o.receiveShadow = true; });
  scene.add(ancient);

  // The grove. Leaf materials get per-tree bloom.
  const treeSource = res.tree.clone();
  addBlossom(treeSource, { count: 8500, size: 0.55, spread: 0.4, seed: 11, sunlight, sunDirection: res.sunLightDirection, time: shared.uTime, antialias: full });
  relight(treeSource);
  treeSource.traverse((o) => {
    const m = (o as Mesh).material as MeshStandardMaterial | undefined;
    if (m?.isMeshStandardMaterial && m.alphaTest > 0) withBloom(m);
    else if (m?.isMeshStandardMaterial) unpurple(m);
  });
  // A glade round the great old tree, open towards the camera, so nothing stands in front of it.
  const great = STATIONS[0].tree!.position;
  const spots = planGrove().filter((s) => s.position.distanceTo(great) > 11 && !(s.position.z > great.z && Math.abs(s.position.x) < 13));
  const maxNear = Math.min(spots.length, options.keepTrees ?? 8);
  const parts = instanceTree(treeSource, maxNear, new Map());
  parts.meshes.forEach((m) => { m.castShadow = true; m.receiveShadow = true; scene.add(m); });

  // Far trees as cut-outs (rendered once, lit for day and for night).
  const cutout = await renderCutouts(renderer, treeSource.clone(), shared, scene);
  const quad = new PlaneGeometry(1, 1).translate(0, 0.5, 0);
  const spotAttr = new InstancedBufferAttribute(new Float32Array(spots.length * 4), 4);
  quad.setAttribute('aSpot', spotAttr);
  const cutoutMaterial = new ShaderMaterial({
    uniforms: { ...shared, uDay: { value: cutout.day }, uNight: { value: cutout.night }, uHeight: { value: cutout.height }, uAspect: { value: cutout.aspect } },
    vertexShader: cutoutVertex,
    fragmentShader: cutoutFragment,
    side: DoubleSide,
  });
  const far = new InstancedMesh(quad, cutoutMaterial, spots.length);
  far.frustumCulled = false;
  scene.add(far);

  // Paper lanterns hanging in the branches near the path (they glow at night).
  const glass = new Set(makeGlassGlow(res.lantern));
  const lanternSource = res.lantern.clone();
  relight(lanternSource, glass);
  const lanterns = new Group();
  const lights: PointLight[] = [];
  {
    const rand = random(5);
    const near = spots.filter((s) => Math.abs(s.position.x) < 16);
    for (let i = 0; i < near.length; i += 2) {
      const s = near[i];
      const o = lanternSource.clone();
      o.scale.setScalar(1.4);
      const toward = Math.sign(s.position.x) * -1;
      o.position.set(s.position.x + toward * (2.2 + rand() * 1.5), 2.6 + rand() * 1.4, s.position.z + (rand() - 0.5) * 2);
      lanterns.add(o);
    }
    // A ring of lanterns under the great tree.
    const a = STATIONS[0].tree!.position;
    for (let i = 0; i < 5; i++) {
      const o = lanternSource.clone();
      o.scale.setScalar(1.5);
      const t = -0.9 + (i / 4) * 1.8;
      o.position.set(a.x + Math.sin(t) * 6.5, 3.2 + Math.cos(i * 2.1) * 0.6, a.z + Math.cos(t) * 4.5);
      lanterns.add(o);
    }
    for (let i = 0; i < 4; i++) {
      const light = lanternLight(new Vector3(), 6, 18);
      lights.push(light);
      scene.add(light);
    }
  }
  scene.add(lanterns);

  // The projects' places: a paper lantern by each project's tree, and a spot on the open
  // side of the path where its folding screen stands.
  const places = STATIONS.slice(1, 4).map((s, i) => {
    const tree = s.tree!.position;
    const ahead = s.target.clone().sub(s.camera).setY(0).normalize();
    const right = new Vector3(-ahead.z, 0, ahead.x);
    const treeSide = Math.sign(right.dot(tree.clone().sub(s.camera))) || 1; // +1: tree on the right
    const spot = s.camera.clone().addScaledVector(ahead, 8.5).addScaledVector(right, treeSide * 1.9).setY(0);
    const lantern = createWayLantern({ height: 1.7, seed: i + 1 });
    lantern.group.position.copy(spot);
    lantern.group.lookAt(s.camera.x, 0, s.camera.z);
    scene.add(lantern.group);
    const stand = s.camera.clone().addScaledVector(ahead, 11).addScaledVector(right, -treeSide * 3.4).setY(2.2);
    return { lantern, stand, side: (-treeSide) as 1 | -1, open: 0 };
  });

  // The skills stop: an ema rack beside the path. The contact stop: a torii at the path's end.
  const rack = createEmaRack({ width: 3.2 });
  {
    const s = STATIONS[4];
    const ahead = s.target.clone().sub(s.camera).setY(0).normalize();
    rack.group.position.copy(s.camera).addScaledVector(ahead, 9).setY(0);
    rack.group.lookAt(s.camera.x, 0, s.camera.z);
    scene.add(rack.group);
  }
  const torii = createTorii({ span: 5 });
  {
    const s = STATIONS[5];
    const ahead = s.target.clone().sub(s.camera).setY(0).normalize();
    torii.group.position.copy(s.camera).addScaledVector(ahead, 16).setY(0);
    torii.group.lookAt(s.camera.x, 0, s.camera.z);
    scene.add(torii.group);
  }
  // The Stealth → Aurora transition's paper crane.
  const crane = createPaperCrane();
  crane.setOpacity(0);
  scene.add(crane.group);
  type Companion = { kind: TransitionKind; start: Vector3; k: number; fade: number; ending: boolean };
  let companion = null as Companion | null;

  // The other transitions' companions (ribbon.ts, papers.ts, streamers.ts).
  const ribbon = createSoundRibbon();
  scene.add(ribbon.mesh);
  const papers = createSamplePapers();
  scene.add(papers.group);
  const streamers = createStreamers();
  scene.add(streamers.mesh);
  // Paper lanterns on posts along the last stretch to the torii, alternating sides; they
  // light one by one on the way to the contact stop and stay lit while you're there.
  const approach = createLanternRow(Array.from({ length: 8 }, (_, i) =>
    // (Wide of the path, clear of the camera as it steps round the rack.)
    new Vector3(i % 2 ? 4.6 : -4.6, 0, STATIONS[4].camera.z - 13 - i * 3.6)));
  scene.add(approach.group);
  const approachLit = new Array<number>(approach.count).fill(0);
  const work = { lead: new Vector3(), spot: new Vector3(), rackRight: new Vector3(), toriiRight: new Vector3() };
  const paperJitter = Array.from({ length: PAPER_COUNT }, (_, i) =>
    new Vector3(Math.sin(i * 12.9) * 0.5, Math.cos(i * 7.3) * 0.35, Math.sin(i * 3.1) * 0.3));
  const fly = { forward: new Vector3(), right: new Vector3(), lead: new Vector3(), aim: new Vector3() };
  const faceQ = new Quaternion();
  const flyQ = new Quaternion();
  const up = new Vector3(0, 1, 0);
  const ramp = (x: number) => { const k = MathUtils.clamp(x, 0, 1); return k * k * (3 - 2 * k); };

  function hideCompanions() {
    crane.setOpacity(0);
    ribbon.update({ head: 0, tail: 0, seconds: 0, night: 0, opacity: 0 });
    papers.setOpacity(0);
    streamers.update({ heads: [], seconds: 0, night: 0, opacity: 0 });
    petals.setBeat(0);
  }

  function rackPoint(out: Vector3) {
    const hang = rack.group.getObjectByName('hang-area');
    if (hang) hang.getWorldPosition(out);
    else out.copy(rack.group.position).setY(1.8);
    return out;
  }

  function placeCompanion(delta: number, seconds: number) {
    const c = companion;
    if (!c) return;
    if (c.ending) c.fade -= delta / 0.3;
    if (c.k >= 1 || c.fade <= 0) {
      companion = null;
      hideCompanions();
      return;
    }
    if (c.kind === 'crane') placeCrane(c, seconds);
    else if (c.kind === 'ribbon') placeRibbon(c, seconds);
    else if (c.kind === 'papers') placePapers(c, seconds);
    else placeStreamers(c, seconds);
  }

  function placeRibbon(c: Companion, seconds: number) {
    const k = c.k;
    // Its head runs ahead of the camera down the path; its tail follows and clears it.
    const head = 0.06 + 0.98 * ramp((k - 0.02) / 0.7);
    const tail = 1.05 * ramp((k - 0.5) / 0.5);
    ribbon.update({ head, tail, seconds, night: 1 - sunlight.value, opacity: Math.min(1, c.fade) });
    // The petals pulse to its beat (about 128 to the minute) while it plays.
    const beat = Math.exp(-((seconds * 2.13) % 1) * 6);
    petals.setBeat(beat * Math.sin(Math.PI * k) * Math.min(1, c.fade));
  }

  function placePapers(c: Companion, seconds: number) {
    const k = c.k;
    camera.getWorldDirection(fly.forward);
    fly.right.crossVectors(fly.forward, up).normalize();
    rackPoint(rackHang);
    work.rackRight.set(1, 0, 0).applyQuaternion(rack.group.quaternion);
    const settle = ramp((k - 0.66) / 0.3);
    papers.sheets.forEach((sheet, i) => {
      const r = i / (PAPER_COUNT - 1);
      const phase = i * 2.39;
      // Blown out of the book one after another, then tumbling ahead like petals...
      const out = ramp((k - 0.025 * i) / 0.3);
      work.lead.copy(camera.position)
        .addScaledVector(fly.forward, 3 + r * 4.2)
        .addScaledVector(fly.right, (((i * 7) % PAPER_COUNT) / PAPER_COUNT - 0.5) * 2.8 + 0.45 * Math.sin(seconds * 1.1 + phase))
        .addScaledVector(up, 0.05 + 0.3 * Math.sin(seconds * 1.7 + phase) + (i % 3) * 0.28);
      sheet.position.copy(c.start).addScaledVector(paperJitter[i], 0.6).lerp(work.lead, out);
      // ...and settling in a row along the ema rack.
      work.spot.copy(rackHang)
        .addScaledVector(work.rackRight, (r - 0.5) * 2.7)
        .addScaledVector(up, ((i % 3) - 1) * 0.32 + 0.15);
      sheet.position.lerp(work.spot, settle);
      const spin = 1 - settle;
      // (Turned the short way round onto the rack: the tumbling angle grows with the
      // scene's age, so easing it straight to the rack would unwind many turns.)
      const rackYaw = rack.group.rotation.y;
      const turn = MathUtils.euclideanModulo(seconds * (1.2 + r) + phase - rackYaw + Math.PI, Math.PI * 2) - Math.PI;
      sheet.rotation.set(
        Math.sin(seconds * 2.1 + phase) * 1.1 * spin,
        rackYaw + turn * spin,
        Math.cos(seconds * 1.6 + phase) * 0.8 * spin,
      );
      sheet.scale.setScalar(MathUtils.lerp(1, 0.7, settle) * (0.35 + 0.65 * out));
    });
    papers.setNight(1 - sunlight.value);
    papers.setOpacity(Math.min(1, k / 0.06) * (1 - ramp((k - 0.9) / 0.1)) * Math.min(1, c.fade));
  }

  function placeStreamers(c: Companion, seconds: number) {
    const k = c.k;
    const heads = Array.from({ length: STREAMER_COUNT }, (_, i) => 1.02 * ramp((k - 0.035 * i) / 0.72));
    streamers.update({
      heads,
      seconds,
      night: 1 - sunlight.value,
      opacity: Math.min(1, k / 0.05) * (1 - ramp((k - 0.88) / 0.12)) * Math.min(1, c.fade),
    });
  }

  function placeCrane(c: Companion, seconds: number) {
    const k = c.k;
    camera.getWorldDirection(fly.forward);
    fly.right.crossVectors(fly.forward, up).normalize();
    // Just ahead of the camera and to one side, bobbing a little; at the end it flies
    // on ahead and up into the blossom, and is gone.
    const away = ramp((k - 0.8) / 0.2);
    fly.lead.copy(camera.position)
      .addScaledVector(fly.forward, 4.4 + away * 8)
      .addScaledVector(fly.right, 1.15)
      .addScaledVector(up, 0.45 + 0.08 * Math.sin(seconds * 2.3) + away * 1.8);
    // (It stays a flat letter until the book has faded from in front of it.)
    crane.group.position.lerpVectors(c.start, fly.lead, ramp((k - 0.3) / 0.38));
    // Face on while it's a letter, then turning to fly away down the path.
    const g = crane.group;
    g.lookAt(camera.position);
    faceQ.copy(g.quaternion);
    fly.aim.copy(g.position).add(fly.forward).addScaledVector(fly.right, -0.4).addScaledVector(up, 0.12);
    g.lookAt(fly.aim);
    flyQ.copy(g.quaternion);
    g.quaternion.slerpQuaternions(faceQ, flyQ, ramp((k - 0.3) / 0.3));
    g.scale.setScalar(MathUtils.lerp(1.15, 0.5, ramp((k - 0.2) / 0.4)));
    crane.pose(ramp((k - 0.2) / 0.34), seconds);
    crane.setNight(1 - sunlight.value);
    crane.setOpacity(Math.min(1, k / 0.12) * (1 - away) * Math.min(1, c.fade));
  }

  const rackHang = new Vector3();
  const projected = new Vector3();

  const petals = createWorldPetals({ uniforms: shared, mask, count: 2400 });
  scene.add(petals.object, petals.burst);
  const fireflies = createFireflies({ uniforms: shared, mask, count: options.fireflies, around: spots.map((s) => s.position) });
  scene.add(fireflies.object);

  // The full tier's extras (MSAA, light shafts, depth of field) are fixed when the world is made.
  const post = createWorldPost({
    renderer, scene, camera, shared,
    sunDirection: res.sunDirection, moonDirection: res.moonDirection,
    full,
    off: options.postOff,
  });
  // A softer, pinker haze than the lake's, thickening with distance into the grove.
  post.atmosphere.uniforms.get('uHazeDay')!.value = new Color(1.0, 0.76, 0.66);
  post.atmosphere.uniforms.get('uHazeNight')!.value = new Color(0.06, 0.05, 0.1);
  post.atmosphere.uniforms.get('uDensity')!.value = 0.0048;
  post.atmosphere.uniforms.get('uFalloff')!.value = 0.04;
  post.atmosphere.uniforms.get('uMist')!.value = 0.025;

  sun.target.position.set(0, 0, -40);
  sun.position.copy(sun.target.position).addScaledVector(res.sunLightDirection, 120);
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 40, far: 240 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.05;

  let current = settings;
  const size = new Vector2(1, 1);
  const view: WorldView = { t: 0, lateral: 0 };
  const pose = viewAt(view);
  const eased = { position: pose.position.clone(), target: pose.target.clone() };
  const pointer = new Vector2();
  let pointerActive = false;
  let scrollSpeed = 0;
  let sweep: { from: number; to: number; start: number } | null = null;
  let lastSeconds = 0;
  let frame = 0;
  let intro = 1;
  const look = new Vector3();

  function applySettings(next: TierSettings) {
    current = next;
    renderer.shadowMap.enabled = next.shadows && !options.postOff?.includes('shadows');
    sun.castShadow = next.shadows;
    petals.setCount(Math.round(next.petals * 2.4));
  }

  function setSize(width: number, height: number) {
    size.set(width, height);
    camera.aspect = width / height;
    // Tall phone screens: widen the view so the trees still frame the content.
    camera.fov = width / height < 1 ? 62 : 46;
    camera.updateProjectionMatrix();
    post.setSize(width, height);
    shared.uResolution.value.copy(renderer.getDrawingBufferSize(new Vector2()));
  }

  const m = new Matrix4();
  const tq = new Quaternion();
  const ts = new Vector3();
  const order: number[] = spots.map((_, i) => i);
  const distance = new Float32Array(spots.length);

  /** The nearest trees become real meshes; the rest stay cut-outs. */
  let nearKey = '';
  /** Recording (options.keepTrees): the trees drawn as meshes so far. */
  const kept: number[] = [];
  function keep(count: number): number[] {
    for (let k = 0; k < count; k++) if (!kept.includes(order[k])) kept.push(order[k]);
    if (kept.length > maxNear) {
      kept.sort((a, b) => distance[a] - distance[b]);
      kept.length = maxNear;
    }
    return kept;
  }
  /** Returns true when the trees drawn as meshes changed (their shadows must be redrawn). */
  function placeTrees(): boolean {
    const eye = camera.position;
    for (let i = 0; i < spots.length; i++) distance[i] = spots[i].position.distanceToSquared(eye);
    order.sort((a, b) => distance[a] - distance[b]);
    const nearest = Math.min(options.nearTrees, maxNear);
    const list = options.keepTrees ? keep(nearest) : order;
    const near = options.keepTrees ? list.length : nearest;
    for (let k = 0; k < near; k++) {
      const s = spots[list[k]];
      tq.setFromAxisAngle(ts.set(0, 1, 0), s.rotation);
      const world = m.compose(s.position, tq, ts.setScalar(s.scale));
      parts.meshes.forEach((mesh, j) => mesh.setMatrixAt(k, new Matrix4().multiplyMatrices(world, parts.local[j])));
      parts.bloom.setX(k, s.bloom);
    }
    parts.meshes.forEach((mesh) => { mesh.count = near; mesh.instanceMatrix.needsUpdate = true; });
    parts.bloom.needsUpdate = true;
    let n = 0;
    for (let k = options.keepTrees ? 0 : near; k < order.length; k++) {
      if (options.keepTrees && kept.includes(order[k])) continue;
      const s = spots[order[k]];
      spotAttr.setXYZW(n++, s.position.x, s.position.z, s.scale, s.rotation > Math.PI ? 1 : -1);
    }
    far.count = n;
    spotAttr.needsUpdate = true;
    const key = list.slice(0, near).join(',');
    const changed = key !== nearKey;
    nearKey = key;
    return changed;
  }

  /** The four lantern lights follow the lanterns nearest the camera. */
  function placeLights(seconds: number) {
    const eye = camera.position;
    const sorted = lanterns.children.slice().sort((a, b) => a.position.distanceToSquared(eye) - b.position.distanceToSquared(eye));
    lights.forEach((light, i) => {
      const o = sorted[i];
      if (!o) return;
      light.position.copy(o.position).y += 0.4;
      light.intensity = 6 * flicker(seconds, i * 1.3);
    });
  }

  /** Everything that can show, shown: the lanterns lit and every companion out, since
   *  their flames, glows and paper only draw (and compile) once visible. */
  /** Draws once from stop `t` through the post chain, everything showing (see precompile). */
  function warmStation(t: number): boolean {
    if (t < 0 || t >= STATIONS.length) return false;
    showAll();
    const pose = viewAt({ t, lateral: 0 });
    camera.position.copy(pose.position);
    camera.lookAt(pose.target);
    post.render(0);
    camera.position.copy(eased.position);
    camera.lookAt(eased.target);
    restoreAll();
    return true;
  }

  function showAll() {
    places.forEach((p) => p.lantern.setOpen(1));
    crane.setOpacity(1);
    crane.pose(1, 0);
    ribbon.update({ head: 1, tail: 0, seconds: 0, night: 1, opacity: 1 });
    papers.setOpacity(1);
    streamers.update({ heads: new Array<number>(STREAMER_COUNT).fill(0.6), seconds: 0, night: 1, opacity: 1 });
    for (let i = 0; i < approach.count; i++) approach.setLit(i, 1);
  }
  function restoreAll() {
    places.forEach((p) => p.lantern.setOpen(p.open));
    approachLit.forEach((lit, i) => approach.setLit(i, lit));
    hideCompanions();
  }

  applySettings(settings);
  // Every shader the world's frames use, compiled in the background (see compileFrame):
  // the world loads while the hero is showing, and must not freeze it.
  showAll();
  const compiled = compileFrame(renderer, post.composer, scene, camera);
  restoreAll();
  await compiled;

  return {
    camera,
    setSize,
    applySettings,
    compile() {
      showAll();
      const done = compileFrame(renderer, post.composer, scene, camera);
      restoreAll();
      return done;
    },
    setView(next) {
      view.t = next.t;
      view.lateral = next.lateral;
    },
    setIntro(amount) {
      intro = MathUtils.clamp(amount, 0, 1);
    },
    setPlace(index, open) {
      const p = places[index];
      if (p) p.open = MathUtils.clamp(open, 0, 1);
    },
    anchor(station) {
      const p = places[station - 1];
      if (p) return { point: p.stand, side: p.side };
      if (station === 4) {
        const hang = rack.group.getObjectByName('hang-area');
        if (hang) hang.getWorldPosition(rackHang);
        else rackHang.copy(rack.group.position).setY(1.8);
        return { point: rackHang, side: 1 };
      }
      if (station === 5) return { point: torii.group.position.clone().setY(torii.span * 0.42), side: 1 };
      return null;
    },
    project(point) {
      projected.copy(point).project(camera);
      return { x: (projected.x + 1) / 2 * size.x, y: (1 - projected.y) / 2 * size.y, ahead: projected.z < 1 };
    },
    setPointer(x, y) {
      pointer.set(x, y);
      pointerActive = true;
    },
    clearPointer() {
      pointerActive = false;
    },
    setScrollSpeed(speed) {
      scrollSpeed = speed;
    },
    setMode(mode, animate) {
      const to = seamFor(mode);
      if (!animate) {
        sweep = null;
        seam.value = to;
        return;
      }
      sweep = { from: seam.value, to, start: performance.now() };
    },
    click(x, y) {
      const hit = petals.burstAt(camera, x, y, spots.map((s) => s.position).concat([STATIONS[0].tree!.position]), lastSeconds);
      return hit;
    },
    precompile() {
      // The shaders are compiled by now (createWorld waits for compileFrame). This draws
      // once from every stop through the real post chain, everything showing, to catch
      // anything left (shadow maps) and fill the chain's buffers before the first flight.
      for (let t = 0; warmStation(t); t++);
    },
    precompileStation: (t) => warmStation(t),
    beginTransition(kind, fromStation) {
      hideCompanions();
      // It starts at the stop's book (or rack): on the line from the camera to it.
      const stand = fromStation === 4 ? rackPoint(new Vector3()) : places[fromStation - 1]?.stand ?? eased.target;
      const start = camera.position.clone().add(stand.clone().sub(camera.position).normalize().multiplyScalar(kind === 'papers' ? 3.2 : 3.4));
      companion = { kind, start, k: 0, fade: 1, ending: false };
      if (kind === 'ribbon') {
        // Along the path just below and to the right of the camera, from the book to
        // beyond the next stop.
        const points: Vector3[] = [];
        for (let i = 0; i <= 48; i++) {
          const s = i / 48;
          const pose = viewAt({ t: fromStation - 0.1 + s * 1.35, lateral: 0 });
          const ahead = pose.target.clone().sub(pose.position).setY(0).normalize();
          const right = new Vector3(-ahead.z, 0, ahead.x);
          const p = pose.position.clone().addScaledVector(right, 1.2 + 0.5 * Math.sin(s * 9)).addScaledVector(up, -0.25 + 0.3 * Math.sin(s * 5.5));
          points.push(p.lerp(stand, 1 - ramp(s / 0.14)));
        }
        ribbon.setPath(points);
      } else if (kind === 'streamers') {
        rackPoint(rackHang);
        work.rackRight.set(1, 0, 0).applyQuaternion(rack.group.quaternion);
        work.toriiRight.set(1, 0, 0).applyQuaternion(torii.group.quaternion);
        const scale = torii.span / 5;
        streamers.setCurves(Array.from({ length: STREAMER_COUNT }, (_, i) => {
          const o = i - (STREAMER_COUNT - 1) / 2;
          const from = rackHang.clone().addScaledVector(work.rackRight, o * 0.42).addScaledVector(up, 0.1);
          const to = torii.group.position.clone().addScaledVector(work.toriiRight, o * 0.8).addScaledVector(up, 4.3 * scale);
          // A low arc out to the left of the path (the camera steps round the rack on the
          // right), so they stay in view ahead of it and never pass over the lens.
          const over = from.clone().lerp(to, 0.5).addScaledVector(up, 0.2 + (i % 3) * 0.3).addScaledVector(work.toriiRight, o * 0.35);
          over.x -= 2.6;
          return { from, over, to };
        }));
      }
    },
    setTransition(progress) {
      if (!companion) return;
      if (progress === null) companion.ending = true;
      else companion.k = progress;
    },
    hanami() {
      petals.storm(lastSeconds);
    },
    setTextRects(rects) {
      const dpr = renderer.getPixelRatio();
      const list = rects.slice(0, mask.uTextRects.value.length);
      list.forEach((r, i) => mask.uTextRects.value[i].set(r.left * dpr, (size.y - r.bottom) * dpr, r.right * dpr, (size.y - r.top) * dpr));
      mask.uTextCount.value = list.length;
    },
    gather(x, y) {
      if (seam.value > 0.5) return; // daytime: no fireflies
      fireflies.gather(camera, x, y, lastSeconds);
    },
    render(delta, seconds) {
      lastSeconds = seconds;
      shared.uTime.value = seconds;
      if (sweep) {
        const k = Math.min(1, (performance.now() - sweep.start) / 1400);
        seam.value = MathUtils.lerp(sweep.from, sweep.to, k * k * (3 - 2 * k));
        if (k >= 1) sweep = null;
      }
      sunlight.value = MathUtils.clamp(dayAmount(), 0, 1);

      // Ease towards the scrolled-to view, a little faster when far behind.
      const target = viewAt(view);
      // (Quick enough to follow a camera flight closely, just smoothing its edges.)
      const follow = 1 - Math.exp(-delta * 11);
      eased.position.lerp(target.position, follow);
      eased.target.lerp(target.target, follow);
      camera.position.copy(eased.position);
      if (pointerActive && !options.reducedMotion()) camera.position.x += pointer.x * 0.25, camera.position.y += pointer.y * 0.12;
      // The opening: a slow crane down and dolly in towards the great tree.
      const k = (1 - intro) * (1 - intro);
      camera.position.y += k * 2.4;
      camera.position.z += k * 9;
      look.copy(eased.target).setY(eased.target.y + k * 1.6);
      camera.lookAt(look);

      placeCompanion(delta, seconds);
      // The approach lanterns: lit one by one by the streamers; otherwise lit while
      // near the contact stop (one after another), and out again further back.
      const streaming = companion?.kind === 'streamers' ? companion.k : -1;
      for (let i = 0; i < approach.count; i++) {
        if (streaming >= 0) {
          approachLit[i] = Math.max(approachLit[i], ramp((streaming - 0.1 - i * 0.085) / 0.12));
        } else {
          const target = view.t > 4.55 ? 1 : 0;
          const rate = target > approachLit[i] ? 1.6 - i * 0.13 : 2;
          approachLit[i] += (target - approachLit[i]) * Math.min(1, delta * rate);
        }
        approach.setLit(i, approachLit[i]);
      }
      approach.setNight(1 - sunlight.value);
      approach.update(seconds);
      for (const p of places) {
        p.lantern.setOpen(p.open);
        p.lantern.setNight(1 - sunlight.value);
        p.lantern.update(seconds);
      }
      for (const prop of [rack, torii]) {
        prop.setNight(1 - sunlight.value);
        prop.update(seconds);
      }

      const treesMoved = placeTrees();
      placeLights(seconds);
      // The sun and the shadowed area stay put, so the shadow map only needs redrawing
      // when other trees come near, and otherwise every third frame (for the sway).
      // (The renderer is shared with the hero, which redraws its shadows every frame.)
      renderer.shadowMap.autoUpdate = false;
      renderer.shadowMap.needsUpdate = treesMoved || frame % 3 === 0;
      frame++;
      petals.update(seconds, camera, pointerActive ? pointer : null, scrollSpeed);
      fireflies.update(seconds, camera);
      post.update(1 - sunlight.value, camera.position.distanceTo(eased.target));
      post.render(delta);
      renderer.shadowMap.autoUpdate = true;
    },
    dispose() {
      post.dispose();
      places.forEach((p) => p.lantern.dispose());
      rack.dispose();
      torii.dispose();
      crane.dispose();
      ribbon.dispose();
      papers.dispose();
      streamers.dispose();
      approach.dispose();
      petals.dispose();
      fireflies.dispose();
      cutout.targets.forEach((t) => t.dispose());
      parts.meshes.forEach((m) => m.dispose());
      far.dispose();
      groundMaterial.dispose();
    },
  };
}

export type { Station };
