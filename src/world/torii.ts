import {
  BoxGeometry,
  type BufferGeometry,
  CatmullRomCurve3,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Path,
  Shape,
  TubeGeometry,
  Vector3,
} from 'three';

/**
 * A vermilion torii gate at the end of the path (contact), and a wooden ema rack
 * (skills) whose plaques are HTML laid over it.
 */
export interface Prop3D {
  readonly group: Group;
  /** 0 = day, 1 = night. */
  setNight(amount: number): void;
  /** Scene seconds (rope and plaque sway). */
  update(seconds: number): void;
  dispose(): void;
}

export interface Torii extends Prop3D {
  /** Opening width between the pillars, metres. */
  readonly span: number;
}

/** Keep ownership local to the prop, even if the scene attaches children to it. */
function frame(name: string, scale: number) {
  const group = new Group();
  group.name = name;
  group.scale.setScalar(scale);
  const block = new BoxGeometry();
  const geometries = new Set<BufferGeometry>();
  const finishes = new Map<MeshStandardMaterial, number>();

  function finish(color: number, roughness: number, metalness = 0) {
    const material = new MeshStandardMaterial({ color, roughness, metalness });
    finishes.set(material, roughness);
    return material;
  }

  function part(parent: Object3D, name: string, geometry: BufferGeometry, material: MeshStandardMaterial) {
    geometries.add(geometry);
    const mesh = new Mesh(geometry, material);
    mesh.name = name;
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  }

  function beam(name: string, material: MeshStandardMaterial, width: number, height: number, depth: number) {
    const mesh = part(group, name, block, material);
    mesh.scale.set(width, height, depth);
    return mesh;
  }

  function setNight(amount: number) {
    const sheen = 1 - 0.2 * MathUtils.clamp(amount, 0, 1);
    for (const [material, roughness] of finishes) material.roughness = roughness * sheen;
  }

  function dispose() {
    group.removeFromParent();
    for (const geometry of geometries) geometry.dispose();
    for (const material of finishes.keys()) material.dispose();
    geometries.clear();
    finishes.clear();
  }

  return { group, finish, part, beam, setNight, dispose };
}

// All courses follow the same sweep. Flare the top edge out past the lower
// edge, keeping most of the rise at the tips beyond the pillars.
function lintel(width: number, height: number, depth: number) {
  const geometry = new BoxGeometry(width, height, depth, 32);
  const vertices = geometry.getAttribute('position');
  for (let i = 0; i < vertices.count; i++) {
    const y = vertices.getY(i);
    const x = vertices.getX(i) * (1 + 0.12 * (y - height / 2));
    vertices.setXY(i, x, y + 0.26 * (x / 4) ** 4);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function shimenawa({ group, finish, part }: ReturnType<typeof frame>) {
  const straw = finish(0xd5a25f, 0.91);
  const ochre = finish(0xad743b, 0.91);
  const paper = finish(0xfff6df, 0.96);
  const rope = new Group();
  rope.name = 'shimenawa';
  rope.position.y = 4.26;
  group.add(rope);

  // Wind three strands around a slack centreline. The pivot passes through
  // both ties so the middle can swing in the breeze without moving the ends.
  const halfLength = 2.18;
  const sag = (t: number) => 0.45 * (t * t - 1);
  const segments = 14 * 8; // Eight samples per turn.
  for (let strand = 0; strand < 3; strand++) {
    const points = [];
    for (let i = 0; i <= segments; i++) {
      const t = 2 * i / segments - 1;
      const angle = 2 * Math.PI * (i / 8 + strand / 3);
      points.push(new Vector3(halfLength * t, sag(t) + 0.036 * Math.cos(angle), 0.036 * Math.sin(angle)));
    }
    const twist = new TubeGeometry(new CatmullRomCurve3(points), segments, 0.041, 5);
    part(rope, 'strand', twist, strand === 0 ? ochre : straw);
  }

  const fold = new Shape();
  fold.moveTo(-0.055, 0);
  fold.lineTo(0.055, 0);
  fold.lineTo(-0.01, -0.16);
  fold.lineTo(0.095, -0.13);
  fold.lineTo(0.015, -0.32);
  fold.lineTo(0.12, -0.29);
  fold.lineTo(0.015, -0.54);
  fold.lineTo(-0.085, -0.5);
  fold.lineTo(-0.025, -0.39);
  fold.lineTo(-0.13, -0.42);
  fold.lineTo(-0.05, -0.23);
  fold.lineTo(-0.155, -0.26);
  const strip = new ExtrudeGeometry(fold, { depth: 0.005, bevelEnabled: false });
  const tassel = new CylinderGeometry(0.027, 0.075, 0.3, 8);
  const streamers: Mesh[] = [];
  for (let i = -4; i <= 4; i++) {
    const t = i * 0.2;
    if (i % 2 === 0) {
      const shide = part(rope, 'shide', strip, paper);
      shide.position.set(halfLength * t, sag(t), 0.033);
      shide.rotation.z = t * 0.12;
      streamers.push(shide);
    } else {
      part(rope, 'tassel', tassel, straw).position.set(halfLength * t, sag(t) - 0.16, 0);
    }
  }

  return (seconds: number) => {
    rope.rotation.x = 0.06 * Math.sin(1.35 * seconds);
    for (let i = 0; i < streamers.length; i++) {
      streamers[i].rotation.x = 0.1 * Math.sin(2.3 * seconds - i * 0.7);
    }
  };
}

export function createTorii(_options: { span?: number } = {}): Torii {
  const span = _options.span ?? 5;
  const gate = frame('torii', span / 5);
  const { group, finish, part, beam, setNight, dispose } = gate;
  const red = finish(0xc8402c, 0.62);
  const lacquer = finish(0x211b20, 0.35);
  const stone = finish(0x343035, 0.94);
  const brass = finish(0xc39350, 0.44, 0.55);

  const pillar = new CylinderGeometry(0.218, 0.265, 5.55, 24);
  const footing = new CylinderGeometry(0.36, 0.41, 0.2, 16);
  const ring = new CylinderGeometry(1, 1, 1, 24);
  for (const side of [-1, 1]) {
    const x = side * 2.5;
    part(group, 'footing', footing, stone).position.set(x, 0.1, 0);
    const post = part(group, 'pillar', pillar, red);
    post.rotation.z = side * 0.036;
    post.position.set(x - side * 0.1, 2.91, 0);
    const sleeve = part(group, 'kamaki', ring, lacquer);
    sleeve.scale.set(0.28, 0.65, 0.28);
    sleeve.position.set(x - side * 0.014, 0.515, 0);
    sleeve.rotation.z = post.rotation.z;
    for (const y of [0.25, 0.81, 5.54]) {
      const collar = part(group, 'collar', ring, lacquer);
      collar.scale.set(0.302, 0.072, 0.302);
      collar.position.set(x - side * (y - 0.14) * 0.036, y, 0);
      collar.rotation.z = post.rotation.z;
    }
    beam('wedge', red, 0.24, 0.085, 0.21).position.set(side * 2.635, 4.61, 0);
    beam('end-cap', lacquer, 0.055, 0.31, 0.274).position.set(side * 3.4, 4.43, 0);
  }

  part(group, 'kasagi', lintel(8, 0.22, 0.68), lacquer).position.y = 5.88;
  part(group, 'shimaki', lintel(7.62, 0.25, 0.51), red).position.y = 5.645;
  beam('nuki', red, 6.8, 0.3, 0.26).position.y = 4.43;
  beam('gakuzuka', red, 0.31, 0.96, 0.24).position.y = 5.05;
  beam('gaku-frame', brass, 0.55, 0.81, 0.085).position.set(0, 5.05, 0.16);
  beam('gaku', lacquer, 0.485, 0.745, 0.03).position.set(0, 5.05, 0.21);

  const update = shimenawa(gate);
  return { group, span, setNight, update, dispose };
}

function hangingEma({ group, finish, part }: ReturnType<typeof frame>, rail: Mesh) {
  const cypress = finish(0xe5b476, 0.83);
  const honey = finish(0xcf935b, 0.8);
  const silk = finish(0xb82e25, 0.68);
  const outline = new Shape();
  outline.moveTo(-0.08, -0.115);
  outline.lineTo(0.08, -0.115);
  outline.lineTo(0.08, -0.012);
  outline.lineTo(0, 0.027);
  outline.lineTo(-0.08, -0.012);
  const eye = new Path();
  eye.absarc(0, 0, 0.009, 0, 2 * Math.PI, true);
  outline.holes.push(eye);
  const plaque = new ExtrudeGeometry(outline, {
    depth: 0.012, curveSegments: 5, bevelSegments: 1, bevelSize: 0.002, bevelThickness: 0.002,
  });
  plaque.translate(0, 0, -0.006);

  // The loop runs over the rail, down the back and through the pierced ema.
  const loop = new TubeGeometry(new CatmullRomCurve3([
    new Vector3(0, -0.11, 0.015), new Vector3(-0.019, -0.03, 0.028),
    new Vector3(-0.014, 0.027, 0.027), new Vector3(0, 0.036, 0),
    new Vector3(0.014, 0.027, -0.027), new Vector3(0.019, -0.03, -0.028),
    new Vector3(0, -0.11, -0.015),
  ], true), 24, 0.0035, 5, true);

  // Keep the inner edge outside the central 70%, including the swing arc.
  const inner = rail.scale.x * 0.35 + 0.1;
  const pendants: Group[] = [];
  for (const side of [-1, 1]) {
    for (const offset of [inner, inner + 0.185]) {
      const pivot = new Group();
      pivot.position.copy(rail.position);
      pivot.position.x = side * offset;
      pivot.rotation.y = side * (offset === inner ? 0.09 : -0.12);
      group.add(pivot);
      part(pivot, 'cord', loop, silk);
      const wood = offset === inner ? cypress : honey;
      part(pivot, 'ema', plaque, wood).position.y = -0.11;
      pendants.push(pivot);
    }
  }

  return (seconds: number) => {
    for (let i = 0; i < pendants.length; i++) {
      const pivot = pendants[i];
      pivot.rotation.x = 0.085 * Math.sin(1.8 * seconds + i * 1.3);
      pivot.rotation.z = 0.035 * Math.sin(1.4 * seconds - i * 1.1);
    }
  };
}

export function createEmaRack(_options: { width?: number } = {}): Prop3D {
  const rack = frame('ema-rack', (_options.width ?? 3.2) / 3.2);
  const { group, finish, part, beam, setNight, dispose } = rack;
  const cedar = finish(0x945333, 0.79);
  const heartwood = finish(0x653522, 0.81);
  const bark = finish(0x372527, 0.86);
  const bronze = finish(0x9e673a, 0.5, 0.48);

  const pitch = Math.atan2(0.21, 0.39);
  const slope = Math.hypot(0.21, 0.39);
  const pin = new CylinderGeometry(0.023, 0.023, 0.02, 8);
  // Cut back the toes of the trestle feet and ease their edges.
  const profile = new Shape();
  profile.moveTo(-0.34, 0);
  profile.lineTo(0.34, 0);
  profile.lineTo(0.34, 0.05);
  profile.lineTo(0.26, 0.11);
  profile.lineTo(-0.26, 0.11);
  profile.lineTo(-0.34, 0.05);
  const foot = new ExtrudeGeometry(profile, {
    depth: 0.18, bevelSize: 0.005, bevelThickness: 0.005, bevelSegments: 1,
  });
  foot.translate(0, 0.005, -0.09).rotateY(Math.PI / 2);
  for (const side of [-1, 1]) {
    const x = side * 1.42;
    part(group, 'foot', foot, heartwood).position.x = x;
    beam('post', cedar, 0.13, 1.83, 0.15).position.set(x, 0.955, 0);
    beam('shoe', bark, 0.15, 0.17, 0.17).position.set(x, 0.19, 0);
    beam('tie', heartwood, 0.16, 0.1, 0.62).position.set(x, 1.79, 0);
    beam('king-post', cedar, 0.1, 0.2, 0.1).position.set(x, 1.93, 0);
    for (const y of [0.34, 1.66]) {
      const peg = part(group, 'peg', pin, bronze);
      peg.rotation.x = Math.PI / 2;
      peg.position.set(x, y, 0.075);
    }

    const roof = beam('roof', bark, 3.2, 0.055, slope);
    roof.position.set(0, 1.935, side * 0.195);
    roof.rotation.x = side * pitch;
    beam('ridge-cap', bronze, 0.08, 0.092, 0.125).position.set(side * 1.56, 2.06, 0);
    beam('fascia', cedar, 3.17, 0.057, 0.046).position.set(0, 1.787, side * 0.37);
    for (const end of [-1, 1]) {
      const rafter = beam('rafter', heartwood, 0.084, 0.075, slope);
      rafter.position.set(end * 1.42, 1.865, side * 0.195);
      rafter.rotation.x = side * pitch;
    }
  }
  beam('ridge', heartwood, 3.1, 0.08, 0.11).position.y = 2.06;
  beam('lintel', cedar, 3.05, 0.115, 0.115).position.y = 1.66;
  const sill = beam('sill', heartwood, 3.02, 0.1, 0.115);
  sill.position.y = 0.34;
  const rail = beam('rail', heartwood, 2.8, 0.058, 0.046);
  rail.position.set(0, 1.5, 0.085);
  // Match the front of the wooden plaques, halfway from rail to sill.
  const area = new Object3D();
  area.name = 'hang-area';
  const top = rail.position.y - rail.scale.y / 2;
  const bottom = sill.position.y + sill.scale.y / 2;
  area.position.set(0, (top + bottom) / 2, rail.position.z + 0.008);
  group.add(area);

  const update = hangingEma(rack, rail);
  return { group, setNight, update, dispose };
}
