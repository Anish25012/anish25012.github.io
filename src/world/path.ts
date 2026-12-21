import { Vector3 } from 'three';

/**
 * The camera's journey through the grove, as a list of stations: one for the great
 * old tree the hero opens onto, one per project (each with its own tree in a
 * different state), then the skills and contact sections. The page maps its scroll
 * position to a fractional station index; inside a project's storyboard the camera
 * also trucks sideways (`lateral`), like unrolling a scroll painting.
 */
export interface Station {
  camera: Vector3;
  target: Vector3;
  /** A sideways detour on the way to the next station (peaks halfway), e.g. around a trunk. */
  via?: { camera: Vector3; target: Vector3 };
  /** This station's own tree, if it has one. */
  tree?: { position: Vector3; scale: number; rotation: number; bloom: number };
}

export interface WorldView {
  /** Fractional station index: 1.5 is halfway from station 1 to station 2. */
  t: number;
  /** -1..1: how far through the current storyboard, as a sideways move. */
  lateral: number;
}

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);

export const STATIONS: Station[] = [
  // The great old tree, seen from beneath its canopy.
  // On to the first project, the walk passes under its canopy, beside the trunk.
  { camera: v(0, 1.8, 7), target: v(0, 6.5, -24), via: { camera: v(7.5, 0.3, 0), target: v(3, -1.5, 0) }, tree: { position: v(0, 0, -24), scale: 1, rotation: 0.4, bloom: 1 } },
  // Projects: buds, full bloom, then petals falling, as if spring moves on as you go.
  { camera: v(3, 1.8, -50), target: v(-3, 3.4, -68), tree: { position: v(-5.5, 0, -63), scale: 1.25, rotation: 1.1, bloom: 0.2 } },
  { camera: v(-3, 2.6, -88), target: v(3, 3.9, -106), tree: { position: v(5.5, 0, -101), scale: 1.25, rotation: 2.6, bloom: 1 } },
  { camera: v(3, 1.4, -126), target: v(-3, 3.8, -144), tree: { position: v(-5.5, 0, -139), scale: 1.25, rotation: 4.2, bloom: 1.9 } },
  // Skills: a small clearing with an ema rack beside the path.
  // (On to the torii, the walk steps round the rack rather than through it.)
  { camera: v(0, 1.8, -160), target: v(0, 2.9, -178), via: { camera: v(3.4, 0.2, 0), target: v(1.2, 0, 0) } },
  // Contact: the torii at the path's end, the open sky beyond.
  { camera: v(0, 1.5, -186), target: v(0, 4.2, -212) },
];

/** How far the camera trucks sideways across a whole storyboard, in metres. */
const LATERAL = 5;

const smooth = (k: number) => k * k * (3 - 2 * k);

export function viewAt(view: WorldView): { position: Vector3; target: Vector3 } {
  const t = Math.max(0, Math.min(STATIONS.length - 1, view.t));
  const i = Math.min(STATIONS.length - 2, Math.floor(t));
  const k = smooth(t - i);
  const a = STATIONS[i];
  const b = STATIONS[i + 1];
  const position = a.camera.clone().lerp(b.camera, k);
  const target = a.target.clone().lerp(b.target, k);
  if (a.via) {
    const bend = Math.sin(Math.PI * k);
    position.addScaledVector(a.via.camera, bend);
    target.addScaledVector(a.via.target, bend);
  }
  const side = view.lateral * LATERAL;
  position.x += side;
  target.x += side * 1.3;
  return { position, target };
}
