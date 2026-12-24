import { describe, expect, it } from 'vitest';
import { cover, coverBox, halfMatrix, halvesAt, type HalfFrame, type MoveTrack, type Tracks } from './tracks';

const tracks: Tracks = {
  width: 1920, height: 960, fps: 60, moveS: 2, closeS: 0.9, perspective: 1600, origin: [0.5, 0.45],
  moves: {}, clips: { 'stop-1': { anchor: [0.75, 0.5, 1, 1] } },
};
const still: HalfFrame = [0, 0, 0, 1, 0, 0, 0, 1, 0, 0];
const apart: HalfFrame = [-60, -600, -400, 0.5, 60, 600, -400, 0.5, 4, -2];
const track: MoveTrack = { line: [-100, 900, 2000, 100], frames: [still, still, apart] };

describe('recorded tracks', () => {
  it('reads the halves between the recorded frames, holds the last one, and ends after it', () => {
    expect(halvesAt(track, 60, 0)).toEqual(still);
    expect(halvesAt(track, 60, 1.5 / 60)?.[1]).toBeCloseTo(-300);
    expect(halvesAt(track, 60, 1.5 / 60)?.[3]).toBeCloseTo(0.75);
    expect(halvesAt(track, 60, 2 / 60)).toEqual(apart);
    expect(halvesAt(track, 60, 3 / 60)).toBeNull();
    expect(halvesAt(track, 60, -1)).toEqual(still);
  });

  it('places a point of the picture on a screen it covers', () => {
    // The same shape: straight scaling.
    expect(cover(1920, 960, 960, 480, 0.75, 0.5)).toEqual({ x: 720, y: 240 });
    // A taller screen crops the sides: the picture is scaled by its height.
    const tall = coverBox(1920, 960, 1000, 1000);
    expect(tall.k).toBeCloseTo(1000 / 960);
    expect(tall.x).toBeCloseTo(-500);
    expect(tall.y).toBeCloseTo(0);
    expect(cover(1920, 960, 1000, 1000, 0.5, 0.5).x).toBeCloseTo(500);
    // A wider screen crops top and bottom.
    expect(cover(1920, 960, 1920, 800, 0.5, 0)).toEqual({ x: 960, y: -80 });
  });

  it('moves the live text exactly as the recorded half moves', () => {
    // At rest the layer is where the page laid it out.
    expect(halfMatrix(tracks, 1920, 960, still, 0, 100, 200)).toEqual({ s: 1, x: 0, y: 0, opacity: 1 });
    // Apart: a point of the first half, as the cut's perspective draws it in the recording...
    const s = 1600 / (1600 + 400);
    const point = { x: 300, y: 400 };
    const want = {
      x: 960 + (point.x + apart[0] + apart[8] - 960) * s,
      y: 432 + (point.y + apart[1] + apart[9] - 432) * s,
    };
    // ...is where the layer's matrix puts the same point of the text.
    const m = halfMatrix(tracks, 1920, 960, apart, 0, 100, 200);
    expect(m.s).toBeCloseTo(s);
    expect(100 + m.x + (point.x - 100) * m.s).toBeCloseTo(want.x);
    expect(200 + m.y + (point.y - 200) * m.s).toBeCloseTo(want.y);
    expect(m.opacity).toBe(0.5);
    // On a screen half the size everything is half as far.
    const half = halfMatrix(tracks, 960, 480, apart, 1, 0, 0);
    const full = halfMatrix(tracks, 1920, 960, apart, 1, 0, 0);
    expect(half.x).toBeCloseTo(full.x / 2);
    expect(half.y).toBeCloseTo(full.y / 2);
  });
});
