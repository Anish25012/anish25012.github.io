import { describe, expect, it } from 'vitest';
import { arrivesInTime, bookAtFrom, bookTime, clipFor, folderFor, hasLoop, idleAfter, isSlow, landingOf, moveKey, oldKey, preloadPlan, reachesEnd, staysLoaded } from './plan';
import type { Tracks } from './tracks';

const today: Tracks = {
  width: 1920, height: 960, fps: 60, moveS: 2, closeS: 0.9, perspective: 1600, origin: [0.5, 0.45], moves: {}, clips: {},
};
const recorded: Tracks = {
  ...today,
  lengths: {
    'day/m-0-1': { frames: 160, landS: 2.1 },
    'day/m-1-0': { frames: 90, landS: 0.95 },
    'day/m-1-2': { frames: 130, landS: 1.68 },
    'split/m-0-1-night': { frames: 160, landS: 2.2 },
  },
};

describe('the clip of a move', () => {
  it('is named after the theme and both stations', () => {
    expect(moveKey('day', 'day', 0, 1)).toBe('day/m-0-1');
    expect(moveKey('night', 'night', 4, 2)).toBe('night/m-4-2');
    expect(moveKey('night', 'night', 5, 0)).toBe('night/m-5-0');
  });

  it('is the split look\'s own only with the opening at one end', () => {
    expect(moveKey('split', 'day', 0, 3)).toBe('split/m-0-3-day');
    expect(moveKey('split', 'night', 3, 0)).toBe('split/m-3-0-night');
    expect(moveKey('split', 'night', 1, 2)).toBe('night/m-1-2');
  });

  it('had other names, for the opening and the first stop only', () => {
    expect(oldKey('day', 'day', 0, 1)).toBe('day/to-1');
    expect(oldKey('night', 'night', 1, 0)).toBe('night/back-1');
    expect(oldKey('split', 'night', 0, 1)).toBe('split/to-1-night');
    expect(oldKey('split', 'day', 1, 0)).toBe('split/back-1-day');
    expect(oldKey('day', 'day', 0, 2)).toBeNull();
    expect(oldKey('day', 'day', 2, 1)).toBeNull();
  });

  it('is the new one where it is recorded, else the old one, else none', () => {
    expect(clipFor(recorded, 'day', 'day', 0, 1)).toBe('day/m-0-1');
    expect(clipFor(recorded, 'day', 'day', 1, 2)).toBe('day/m-1-2');
    expect(clipFor(recorded, 'split', 'night', 0, 1)).toBe('split/m-0-1-night');
    // Not recorded yet, look by look.
    expect(clipFor(recorded, 'split', 'day', 0, 1)).toBe('split/to-1-day');
    expect(clipFor(recorded, 'night', 'night', 1, 0)).toBe('night/back-1');
    expect(clipFor(recorded, 'day', 'day', 2, 1)).toBeNull();
    expect(clipFor(today, 'day', 'day', 0, 1)).toBe('day/to-1');
    expect(clipFor(today, 'day', 'day', 0, 2)).toBeNull();
  });

  it('lands when the recording says, or with the old names\' two lengths', () => {
    expect(landingOf(recorded, 'day/m-1-2', 2)).toBe(1.68);
    expect(landingOf(recorded, 'day/m-1-0', 0)).toBe(0.95);
    expect(landingOf(recorded, 'night/to-1', 1)).toBe(2);
    expect(landingOf(today, 'day/to-1', 1)).toBe(2);
    expect(landingOf(today, 'day/back-1', 0)).toBe(0.9);
  });
});

describe('when the stop\'s content comes in', () => {
  const timed: Tracks = {
    ...today,
    lengths: {
      'day/m-0-1': { frames: 160, landS: 2.1, flightS: 1.7, appearS: 1.05 },
      'day/m-1-2': { frames: 155, landS: 2.08, flightS: 1.68, appearS: 1.04 },
      'day/m-2-0': { frames: 90, landS: 0.95, flightS: 0.9, appearS: null },
      'day/m-3-1': { frames: 130, landS: 1.7 },
      'day/m-4-1': { frames: 130, landS: 1.5, flightS: 1.6, appearS: null },
    },
  };
  it('is as the camera arrives between two stops, and at the end from and to the opening', () => {
    expect(bookTime(timed, 'day/m-1-2', 1, 2)).toBe(1.68);
    expect(bookTime(timed, 'day/m-0-1', 0, 1)).toBe(2.1);
    expect(bookTime(timed, 'day/m-2-0', 2, 0)).toBe(0.95);
  });
  it('is the end where the recording does not say, and never after it', () => {
    expect(bookTime(timed, 'day/m-3-1', 3, 1)).toBe(1.7);
    expect(bookTime(timed, 'day/m-3-1', 3, 1, 'appear')).toBe(1.7);
    expect(bookTime(timed, 'day/m-4-1', 4, 1)).toBe(1.5);
    expect(bookTime(timed, 'day/m-4-1', 4, 1, 'appear')).toBe(1.5);
    expect(bookTime(today, 'day/to-1', 0, 1)).toBe(2);
  });
  it('can be chosen for filming, for moves to a stop', () => {
    expect((['appear', 'flight', 'land'] as const).map((at) => bookTime(timed, 'day/m-1-2', 1, 2, at))).toEqual([1.04, 1.68, 2.08]);
    expect((['appear', 'flight', 'land'] as const).map((at) => bookTime(timed, 'day/m-0-1', 0, 1, at))).toEqual([1.05, 1.7, 2.1]);
    expect(bookTime(timed, 'day/m-2-0', 2, 0, 'appear')).toBe(0.95);
    expect(bookAtFrom('?debug&bookat=appear')).toBe('appear');
    expect(bookAtFrom('?bookat=appear')).toBeNull();
    expect(bookAtFrom('?debug&bookat=never')).toBeNull();
    expect(bookAtFrom('?debug')).toBeNull();
  });
});

describe('a clip on its way', () => {
  it('is all here once what has been downloaded reaches its end', () => {
    expect(reachesEnd([[0, 2.6]], 2.6)).toBe(true);
    expect(reachesEnd([[0, 0.7]], 2.6)).toBe(false);
    expect(reachesEnd([[0, 0.7], [2, 2.6]], 2.6)).toBe(false);
    expect(reachesEnd([], 2.6)).toBe(false);
    expect(reachesEnd([[0, 1]], NaN)).toBe(false);
  });
  it('has stalled only by the time that passes without a new frame while the page runs', () => {
    let idle = 0;
    for (let i = 0; i < 40; i++) idle = idleAfter(idle, 16, false);
    expect(idle).toBe(640);
    expect(idleAfter(idle, 16, true)).toBe(0);
    // One long frame, or a while in another tab, is not a stall.
    expect(idleAfter(0, 5000, false)).toBe(100);
  });
  it('stays if it is planned; if only kept, on a slow connection, once it is all here', () => {
    const plan = { clips: ['a'], keep: ['b'] };
    expect(staysLoaded(plan, 'a', false, false)).toBe(true);
    expect(staysLoaded(plan, 'b', false, false)).toBe(true);
    expect(staysLoaded(plan, 'b', false, true)).toBe(false);
    expect(staysLoaded(plan, 'b', true, true)).toBe(true);
    expect(staysLoaded(plan, 'c', true, false)).toBe(false);
    // (What is fetched after the rest stays like what is planned.)
    expect(staysLoaded({ ...plan, then: ['d'] }, 'd', false, false)).toBe(true);
  });

  it('is started while it arrives only if the rest will be here with time to spare', () => {
    // Nothing of it yet, or nothing seen to arrive: no.
    expect(arrivesInTime(0, 2.2, 0, 300)).toBe(false);
    expect(arrivesInTime(0.3, 2.2, 0, 300)).toBe(false);
    // All of it: yes, however it came.
    expect(arrivesInTime(2.18, 2.2, 0, 0)).toBe(true);
    expect(arrivesInTime(2.18, 2.2, 2.18, 9000)).toBe(true);
    // Arriving three times as fast as it plays: yes.
    expect(arrivesInTime(0.75, 2.2, 0.75, 250)).toBe(true);
    // ...but not on the word of a single burst: it has to be watched for a moment.
    expect(arrivesInTime(0.75, 2.2, 0.75, 20)).toBe(false);
    // A part the browser had kept, there at once, and the rest coming slowly: no, whatever is here already.
    expect(arrivesInTime(0.9, 2.2, 0.05, 300)).toBe(false);
    // ...and with the rest coming fast: yes.
    expect(arrivesInTime(0.9, 2.2, 0.4, 300)).toBe(true);
    // As measured on the site at 20 Mbit/s: not at the browser's first word (0.23 s after 225 ms), a moment later.
    expect(arrivesInTime(0.23, 2.18, 0.23, 225)).toBe(false);
    expect(arrivesInTime(0.47, 2.18, 0.47, 425)).toBe(true);
    // And at 10 Mbit/s, where the browser said yes with 0.02 s to spare: not then.
    expect(arrivesInTime(0.79, 2.18, 0.79, 1648)).toBe(false);
  });
});

describe('what is loaded', () => {
  it('has a loop for the first stop, and for those that moves are recorded to or from', () => {
    expect([1, 2, 3].map((n) => hasLoop(today, n))).toEqual([true, false, false]);
    expect([1, 2, 3].map((n) => hasLoop(recorded, n))).toEqual([true, true, false]);
    expect(hasLoop({ ...today, lengths: { 'night/m-3-0': { frames: 9, landS: 1 } } }, 3)).toBe(true);
  });

  it('is the next stop first, and then the way one stop back', () => {
    expect(preloadPlan(0, false)).toEqual({ clips: [[0, 1]], then: [], keep: [[1, 0]], loops: [1], stills: [] });
    expect(preloadPlan(1, false)).toEqual({ clips: [[1, 2]], then: [[1, 0]], keep: [[0, 1]], loops: [1, 2], stills: [] });
    expect(preloadPlan(2, false)).toEqual({ clips: [[2, 3]], then: [[2, 1]], keep: [], loops: [2, 3], stills: [] });
    expect(preloadPlan(4, false)).toEqual({ clips: [[4, 5]], then: [[4, 3]], keep: [], loops: [4, 5], stills: [] });
    expect(preloadPlan(5, false)).toEqual({ clips: [], then: [[5, 4]], keep: [], loops: [5], stills: [] });
  });

  it('is only the next stop on a phone, and the way back from the first, as it was', () => {
    expect(preloadPlan(0, false, false)).toEqual({ clips: [[0, 1]], then: [], keep: [[1, 0]], loops: [1], stills: [] });
    expect(preloadPlan(1, false, false)).toEqual({ clips: [[1, 2], [1, 0]], then: [], keep: [[0, 1]], loops: [1, 2], stills: [] });
    expect(preloadPlan(2, false, false)).toEqual({ clips: [[2, 3]], then: [], keep: [], loops: [2, 3], stills: [] });
    expect(preloadPlan(5, false, false)).toEqual({ clips: [], then: [], keep: [], loops: [5], stills: [] });
  });

  it('is no clip at all on a slow connection: the loop on show, and the next still', () => {
    for (let station = 0; station <= 5; station++) {
      const plan = preloadPlan(station, true);
      expect(plan.clips).toEqual([]);
      expect(plan.then).toEqual([]);
      expect(plan.loops).toEqual(station ? [station] : []);
      expect(plan.stills).toEqual(station < 5 ? [station + 1] : []);
    }
    expect(preloadPlan(1, true).keep).toEqual([[0, 1], [1, 0]]);
  });

  it('knows a slow connection', () => {
    expect(isSlow(undefined)).toBe(false);
    expect(isSlow({})).toBe(false);
    expect(isSlow({ effectiveType: '4g', saveData: false })).toBe(false);
    expect(isSlow({ effectiveType: '4g', saveData: true })).toBe(true);
    for (const effectiveType of ['slow-2g', '2g', '3g']) expect(isSlow({ effectiveType })).toBe(true);
  });

  it('comes from the smaller set on a smaller screen, once there is one', () => {
    expect(folderFor(today, 1280, 1)).toBe('/recorded');
    const small = { ...today, small: true };
    expect(folderFor(small, 1440, 1)).toBe('/recorded/small');
    expect(folderFor(small, 1280, 1.5)).toBe('/recorded');
    expect(folderFor(small, 720, 2)).toBe('/recorded/small');
    expect(folderFor({ ...today, small: false }, 1280, 1)).toBe('/recorded');
  });

  it('comes from the smaller set on a slow connection, whatever the screen', () => {
    const small = { ...today, small: true };
    expect(folderFor(small, 1920, 1, { effectiveType: '4g' })).toBe('/recorded');
    expect(folderFor(small, 1920, 1, { effectiveType: '3g' })).toBe('/recorded/small');
    expect(folderFor(small, 1920, 1, { effectiveType: '2g' })).toBe('/recorded/small');
    expect(folderFor(small, 1920, 1, { saveData: true })).toBe('/recorded/small');
    expect(folderFor(small, 1920, 1, undefined)).toBe('/recorded');
    // The browser's own figure for the speed does not count: it reads low on fast lines too.
    expect(folderFor(small, 1920, 1, { effectiveType: '4g', downlink: 1.5 } as { effectiveType: string })).toBe('/recorded');
    // (Without a smaller set there is only the one.)
    expect(folderFor(today, 1920, 1, { effectiveType: '3g' })).toBe('/recorded');
  });
});
