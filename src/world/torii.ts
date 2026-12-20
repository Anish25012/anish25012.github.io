import { Group } from 'three';

/**
 * CONTRACT (stub; the full versions are built in codex/torii).
 * A vermilion torii gate at the end of the path (contact), and a wooden ema rack
 * (skills) whose plaques are HTML laid over it. Both are added to the scene by world.ts.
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

export function createTorii(_options: { span?: number } = {}): Torii {
  const group = new Group();
  group.name = 'torii';
  return { group, span: _options.span ?? 5, setNight() {}, update() {}, dispose() {} };
}

export function createEmaRack(_options: { width?: number } = {}): Prop3D {
  const group = new Group();
  group.name = 'ema-rack';
  return { group, setNight() {}, update() {}, dispose() {} };
}
