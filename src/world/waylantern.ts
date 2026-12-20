import { Group } from 'three';

/**
 * A standing paper lantern (andon) that marks a project's place on the path through
 * the grove. As the visitor arrives it lights and opens. Stub: implemented in its own task.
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

export function createWayLantern(_options: WayLanternOptions = {}): WayLantern {
  const group = new Group();
  return { group, setOpen() {}, setNight() {}, update() {}, dispose() {} };
}
