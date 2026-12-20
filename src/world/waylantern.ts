import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  CylinderGeometry,
  DoubleSide,
  Group,
  LatheGeometry,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Sprite,
  SpriteMaterial,
  Vector2,
} from 'three';

/**
 * A standing paper lantern (andon) that marks a project's place on the path through
 * the grove. As the visitor arrives it lights and opens.
 */
export interface WayLanternOptions {
  /** Overall height in metres. Defaults to 1.6. */
  height?: number;
  /** Varies the flicker between lanterns. Defaults to 1. */
  seed?: number;
}

export interface WayLantern {
  /** Add to the scene; position and rotate this group. */
  readonly group: Group;
  /** 0 = unlit and closed, 1 = fully lit and open. Clamped. */
  setOpen(amount: number): void;
  /** 0 = day, 1 = night: how strongly the light shows. Clamped. */
  setNight(amount: number): void;
  /** Scene seconds, for the flame's flicker. */
  update(seconds: number): void;
  dispose(): void;
}

/** The halo fades to clear before the edge of the sprite. */
function makeHalo(): CanvasTexture | null {
  if (typeof document === 'undefined' || typeof CanvasRenderingContext2D === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, '#ffffffff');
  gradient.addColorStop(0.2, '#ffffff88');
  gradient.addColorStop(0.55, '#ffffff22');
  gradient.addColorStop(1, '#ffffff00');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  return new CanvasTexture(canvas);
}

export function createWayLantern(_options: WayLanternOptions = {}): WayLantern {
  const { height = 1.6, seed = 1 } = _options;
  const group = new Group();
  group.name = 'way-lantern';
  group.scale.setScalar(height / 1.6);

  const block = new BoxGeometry();
  const sheet = new PlaneGeometry();
  const wood = new MeshStandardMaterial({ color: 0x48291f, roughness: 0.8 });
  const paper = new MeshStandardMaterial({
    color: 0xf3e6cf,
    side: DoubleSide,
    roughness: 0.92,
    emissive: 0xffb45c,
    emissiveIntensity: 0,
  });

  function timber(parent: Group, name: string, width: number, height: number, depth: number) {
    const beam = new Mesh(block, wood);
    beam.name = name;
    beam.scale.set(width, height, depth);
    beam.castShadow = true;
    parent.add(beam);
    return beam;
  }

  // The posts continue up from the legs, either side of the paper.
  const halfWidth = 0.21;
  const width = 2 * halfWidth;
  const centre = 1.13;
  const panelHeight = 0.58;
  const lidBase = 1.46;
  const lid = new Group();
  lid.name = 'lid';
  lid.position.y = lidBase;
  group.add(lid);

  for (const x of [-0.23, 0.23]) {
    for (const z of [-0.23, 0.23]) {
      timber(group, 'leg', 0.04, 1.42, 0.04).position.set(x, 0.71, z);
      // Sliding pegs keep the raised roof attached to the corner posts.
      timber(lid, 'peg', 0.018, 0.07, 0.018).position.set(x, -0.035, z);
    }
    timber(group, 'rail', 0.026, 0.032, width).position.set(x, 0.19, 0);
    timber(group, 'rail', width, 0.032, 0.026).position.set(0, 0.19, x);
    timber(group, 'lintel', 0.04, 0.04, width).position.set(x, 1.44, 0);
    timber(group, 'lintel', 0.5, 0.04, 0.04).position.set(0, 1.44, x);
  }
  timber(group, 'sill', 0.53, 0.04, 0.53).position.y = 0.82;

  function panel(parent: Group, name: string, width: number) {
    const mesh = new Mesh(sheet, paper);
    mesh.name = name;
    mesh.scale.set(width, panelHeight, 1);
    parent.add(mesh);
    return mesh;
  }

  panel(group, 'paper-back', width).position.set(0, centre, -0.23);
  for (const side of [-1, 1]) {
    const wall = panel(group, side < 0 ? 'paper-left' : 'paper-right', width);
    wall.position.set(side * 0.23, centre, 0);
    wall.rotation.y = side * Math.PI / 2;
  }

  /** Each door's origin is its outer hinge, with the free edge towards the middle. */
  function door(side: -1 | 1) {
    const hinge = new Group();
    hinge.name = side < 0 ? 'door-left' : 'door-right';
    hinge.position.set(side * halfWidth, centre, 0.23);
    group.add(hinge);
    const mid = -side * halfWidth / 2;
    panel(hinge, 'paper-front', halfWidth).position.x = mid;
    for (const x of [0.007, halfWidth - 0.007]) {
      timber(hinge, 'stile', 0.014, panelHeight, 0.018).position.x = -side * x;
    }
    for (const y of [-0.28, -0.18, 0.18, 0.28]) {
      timber(hinge, 'lattice', halfWidth - 0.028, 0.012, 0.014).position.set(mid, y, 0);
    }
    return hinge;
  }
  const left = door(-1);
  const right = door(1);

  timber(lid, 'eaves', 0.61, 0.024, 0.61).position.y = 0.012;
  const roof = new Mesh(new CylinderGeometry(0.105, 0.42, 0.09, 4), wood);
  roof.name = 'roof';
  roof.rotation.y = Math.PI / 4;
  roof.position.y = 0.069;
  roof.castShadow = true;
  lid.add(roof);
  timber(lid, 'cap', 0.16, 0.026, 0.16).position.y = 0.127;

  // Turned oil lamp with a shallow brass cup and a tapered flame.
  const brass = new MeshStandardMaterial({ color: 0xad7140, metalness: 0.55, roughness: 0.45 });
  const lamp = new Mesh(new LatheGeometry([
    new Vector2(0.09, 0), new Vector2(0.09, 0.015), new Vector2(0.025, 0.045),
    new Vector2(0.018, 0.14), new Vector2(0.075, 0.165), new Vector2(0.08, 0.19),
    new Vector2(0, 0.19),
  ], 12), brass);
  lamp.name = 'lamp';
  lamp.position.y = 0.84;
  group.add(lamp);

  const fire = new MeshStandardMaterial({ color: 0xffbc60, emissive: 0xffc16a, emissiveIntensity: 0 });
  const flame = new Mesh(new LatheGeometry([
    new Vector2(0, 0), new Vector2(0.037, 0.02), new Vector2(0.046, 0.055),
    new Vector2(0.038, 0.09), new Vector2(0.014, 0.145), new Vector2(0, 0.2),
  ], 12), fire);
  flame.name = 'flame';
  flame.position.y = 1.03;
  flame.visible = false;
  group.add(flame);

  const halo = makeHalo();
  const glow = new Sprite(new SpriteMaterial({
    map: halo,
    color: 0xffad51,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    opacity: 0,
  }));
  glow.name = 'glow';
  glow.position.y = 1.11;
  glow.scale.set(0.9, 0.9, 1);
  glow.visible = false;
  group.add(glow);

  const phase = seed * 2.4;
  let open = 0;
  let night = 0;
  let flicker = 1;

  function illuminate() {
    const light = open * (0.35 + 0.65 * night);
    paper.emissiveIntensity = 1.2 * light;
    flame.visible = light > 0;
    glow.visible = light > 0 && halo !== null;
    fire.emissiveIntensity = 3 * light * flicker;
    glow.material.opacity = 0.9 * light * flicker;
  }

  return {
    group,
    setOpen(amount) {
      open = MathUtils.clamp(amount, 0, 1);
      const travel = MathUtils.smoothstep(open, 0, 1);
      const angle = MathUtils.degToRad(70) * travel;
      left.rotation.y = -angle;
      right.rotation.y = angle;
      lid.position.y = lidBase + 0.06 * travel;
      illuminate();
    },
    setNight(amount) {
      night = MathUtils.clamp(amount, 0, 1);
      illuminate();
    },
    update(seconds) {
      flicker = 1 + 0.05 * Math.sin(15 * seconds + phase) + 0.03 * Math.sin(26 * seconds + 2 * phase);
      illuminate();
    },
    dispose() {
      block.dispose();
      sheet.dispose();
      roof.geometry.dispose();
      lamp.geometry.dispose();
      flame.geometry.dispose();
      wood.dispose();
      paper.dispose();
      brass.dispose();
      fire.dispose();
      glow.material.dispose();
      halo?.dispose();
    },
  };
}
