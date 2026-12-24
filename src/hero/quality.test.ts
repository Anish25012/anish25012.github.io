import { describe, expect, it, vi } from 'vitest';
import {
  chooseTier,
  type DeviceInfo,
  FrameGovernor,
  LIGHT_MODELS,
  modelUrl,
  liveOnly,
  prefersRecorded,
  readDeviceInfo,
  TIER_SETTINGS,
  tierFromUrl,
} from './quality';
import type { Tier } from './types';

const desktop: DeviceInfo = {
  webgl2: true,
  renderer: 'ANGLE (NVIDIA GeForce RTX 3070 Ti Direct3D11)',
  deviceMemory: 16,
  cores: 12,
  mobile: false,
  saveData: false,
};

describe('chooseTier', () => {
  it.each(['full', 'lite', 'fallback'] as const)('honours %s even without WebGL2', (tier) => {
    expect(chooseTier({ ...desktop, webgl2: false }, tier)).toBe(tier);
  });

  it('ignores invalid overrides at runtime', () => {
    expect(chooseTier(desktop, 'ultra' as Tier)).toBe('full');
  });

  it('requires WebGL2 even on mobile', () => {
    expect(chooseTier({ ...desktop, webgl2: false, mobile: true }, null)).toBe('fallback');
  });

  it('respects data saving even on mobile', () => {
    expect(chooseTier({ ...desktop, saveData: true, mobile: true })).toBe('fallback');
  });

  it.each(['Google SwiftShader', 'llvmpipe', 'softpipe', 'Software', 'Microsoft Basic Render Driver'])(
    'rejects %s before applying mobile limits',
    (renderer) => {
      expect(chooseTier({ ...desktop, renderer, mobile: true })).toBe('fallback');
    },
  );

  it('limits a mobile device even with a strong GPU', () => {
    expect(chooseTier({ ...desktop, mobile: true })).toBe('lite');
  });

  it('limits memory and core count independently at four or fewer', () => {
    expect(chooseTier({ ...desktop, deviceMemory: 4 })).toBe('lite');
    expect(chooseTier({ ...desktop, cores: 4 })).toBe('lite');
    expect(chooseTier({ ...desktop, deviceMemory: 2 })).toBe('lite');
    expect(chooseTier({ ...desktop, cores: 2 })).toBe('lite');
    expect(chooseTier({ ...desktop, deviceMemory: 5, cores: 5 })).toBe('full');
  });

  it.each([
    'ANGLE (Intel(R) UHD Graphics 620 Direct3D11)',
    'Intel HD', 'UHD Graphics', 'Iris', 'Mali', 'Adreno', 'PowerVR', 'VideoCore',
  ])('limits %s on desktop', (renderer) => {
    expect(chooseTier({ ...desktop, renderer })).toBe('lite');
  });

  it('allows full quality on a discrete GPU or desktop Apple Silicon', () => {
    expect(chooseTier(desktop)).toBe('full');
    expect(chooseTier({ ...desktop, renderer: 'Apple M2' })).toBe('full');
  });

  it('does not penalise missing hardware hints', () => {
    expect(chooseTier({ ...desktop, renderer: '', cores: undefined, deviceMemory: undefined }))
      .toBe('full');
  });
});

describe('liveOnly', () => {
  it('is asked for with ?quality=live and nothing else', () => {
    expect(liveOnly('?quality=live')).toBe(true);
    expect(liveOnly('?debug&quality=live')).toBe(true);
    expect(liveOnly('')).toBe(false);
    expect(liveOnly('?quality=lite')).toBe(false);
    expect(liveOnly('?quality=recorded')).toBe(false);
    // (It is not a tier: the automatic choice among the live ones still applies.)
    expect(tierFromUrl('?quality=live')).toBeNull();
  });
});

describe('prefersRecorded', () => {
  const laptop: DeviceInfo = { ...desktop, renderer: 'ANGLE (Intel, Intel(R) UHD Graphics 630 (0x00003E9B) Direct3D11 vs_5_0 ps_5_0, D3D11)' };
  const screen = { width: 1920, height: 945, reducedMotion: false };

  it('chooses the recordings for built-in graphics on a desktop screen', () => {
    expect(prefersRecorded(laptop, screen)).toBe(true);
    expect(prefersRecorded({ ...laptop, renderer: 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11)' }, screen)).toBe(true);
  });

  it('leaves a strong card live, unless its measured frames ran long', () => {
    expect(prefersRecorded(desktop, screen)).toBe(false);
    expect(prefersRecorded(desktop, screen, true)).toBe(true);
  });

  it('keeps phones, upright or narrow screens, reduced motion, data saver and software drawing as they are', () => {
    expect(prefersRecorded({ ...laptop, mobile: true }, screen)).toBe(false);
    expect(prefersRecorded(laptop, { ...screen, width: 700 })).toBe(false);
    expect(prefersRecorded(laptop, { ...screen, width: 800, height: 1200 })).toBe(false);
    expect(prefersRecorded(laptop, { ...screen, reducedMotion: true }, true)).toBe(false);
    expect(prefersRecorded({ ...laptop, saveData: true }, screen)).toBe(false);
    expect(prefersRecorded({ ...laptop, webgl2: false }, screen)).toBe(false);
    expect(prefersRecorded({ ...laptop, renderer: 'Google SwiftShader' }, screen, true)).toBe(false);
  });
});

describe('tierFromUrl', () => {
  it.each(['full', 'lite', 'fallback'])('reads %s alongside other parameters', (tier) => {
    expect(tierFromUrl(`?mode=day&tier=${tier}&debug=1`)).toBe(tier);
  });

  it.each([['full', 'full'], ['lite', 'lite'], ['recorded', 'recorded'], ['static', 'fallback']] as const)('reads ?quality=%s as %s', (quality, tier) => {
    expect(tierFromUrl(`?debug&quality=${quality}`)).toBe(tier);
  });

  it('prefers ?quality over ?tier', () => {
    expect(tierFromUrl('?tier=full&quality=static')).toBe('fallback');
  });

  it.each(['', '?tier=ultra', '?tier=FULL', '?tier=', '?mode=lite', '?quality=fallback', '?quality=high'])('ignores "%s"', (search) => {
    expect(tierFromUrl(search)).toBeNull();
  });
});

it('freezes the shared settings and both presets', () => {
  expect(Object.isFrozen(TIER_SETTINGS)).toBe(true);
  expect(Object.isFrozen(TIER_SETTINGS.full)).toBe(true);
  expect(Object.isFrozen(TIER_SETTINGS.lite)).toBe(true);
});

describe('FrameGovernor', () => {
  it('starts warm-up at the first sample and excludes those frames from the mean', () => {
    const governor = new FrameGovernor({ warmupMs: 500, windowMs: 100 });
    for (let now = 10000; now < 10500; now += 100) {
      expect(governor.sample(100, now)).toBe('ok');
    }
    for (let now = 10500; now <= 10600; now += 20) {
      expect(governor.sample(20, now)).toBe('ok');
    }
  });

  it('keeps steady 16.7 ms frames at the current tier across ring wraparound', () => {
    const governor = new FrameGovernor();
    for (let i = 0; i < 600; i++) {
      expect(governor.sample(16.7, i * 16.7)).toBe('ok');
    }
  });

  it('requires fresh warm-up and a full window for each downgrade at 33 ms', () => {
    const governor = new FrameGovernor();
    const downgrades: number[] = [];
    for (let i = 0; i <= 250; i++) {
      if (governor.sample(33, i * 33) === 'downgrade') downgrades.push(i);
    }
    // 46 intervals to warm up, then 61 to span at least 2000 ms.
    expect(downgrades).toEqual([107, 214]);
  });

  it('ignores a single 400 ms pause even when it spans the window boundary', () => {
    const governor = new FrameGovernor({ warmupMs: 0, windowMs: 400 });
    expect(governor.sample(16, 0)).toBe('ok');
    expect(governor.sample(400, 400)).toBe('ok');
    expect(governor.sample(16, 416)).toBe('ok');
  });

  it('measures warm-up from reset and discards the previous partial window', () => {
    const governor = new FrameGovernor({ warmupMs: 100, windowMs: 100 });
    governor.sample(50, 0);
    governor.sample(50, 100);
    governor.sample(50, 150);
    governor.reset(160);
    expect(governor.sample(50, 210)).toBe('ok');
    expect(governor.sample(50, 260)).toBe('ok');
    expect(governor.sample(50, 310)).toBe('ok');
    expect(governor.sample(50, 360)).toBe('downgrade');
  });

  it('drops expired frames and requires a mean strictly above the chosen budget', () => {
    const governor = new FrameGovernor({ warmupMs: 0, windowMs: 50, budgetMs: 25 });
    expect(governor.sample(10, 0)).toBe('ok');
    expect(governor.sample(25, 25)).toBe('ok');
    expect(governor.sample(25, 50)).toBe('ok');
    expect(governor.sample(25, 75)).toBe('ok');
    expect(governor.sample(26, 101)).toBe('downgrade');
  });

  it('drops the oldest sample when more than 240 frames fit in a window', () => {
    const governor = new FrameGovernor({ warmupMs: 0, windowMs: 2400, budgetMs: 9 });
    for (let i = 0; i <= 240; i++) {
      expect(governor.sample(10, i * 10)).toBe('ok');
    }
    expect(governor.sample(20, 2420)).toBe('downgrade');
  });
});

describe('readDeviceInfo', () => {
  it('uses RENDERER and shrinks the Firefox probe without requesting either extension', () => {
    const canvas = { width: 300, height: 150 };
    const gl = { canvas, RENDERER: 1, getParameter: vi.fn(() => 'GPU'), getExtension: vi.fn() };
    const win = {
      navigator: { userAgent: 'Gecko/20100101 Firefox/143.0' },
      document: { createElement: () => ({ getContext: () => gl }) },
    } as unknown as Window;
    expect(readDeviceInfo(win).renderer).toBe('GPU');
    expect(gl.getParameter).toHaveBeenCalledWith(gl.RENDERER);
    expect(gl.getExtension).not.toHaveBeenCalled();
    expect(canvas).toEqual({ width: 1, height: 1 });
  });

  it('handles jsdom without WebGL', () => {
    expect(readDeviceInfo()).toMatchObject({ webgl2: false, renderer: '' });
  });

  it.each([true, false])('reads the renderer and releases WebGL2 (debug available: %s)', (debug) => {
    const loseContext = vi.fn();
    const gl = {
      RENDERER: 1,
      getParameter: (key: number) => key === 2 ? 'Apple M2' : 'WebKit WebGL',
      getExtension(name: string) {
        if (name === 'WEBGL_lose_context') return { loseContext };
        if (name === 'WEBGL_debug_renderer_info' && debug) return { UNMASKED_RENDERER_WEBGL: 2 };
        return null;
      },
    };
    const getContext = vi.fn(() => gl);
    const win = {
      document: { createElement: () => ({ getContext }) },
      navigator: {
        deviceMemory: 8,
        hardwareConcurrency: 6,
        userAgentData: { mobile: true },
        connection: { saveData: true },
      },
    } as unknown as Window;

    expect(readDeviceInfo(win)).toEqual({
      webgl2: true,
      renderer: debug ? 'Apple M2' : 'WebKit WebGL',
      deviceMemory: 8,
      cores: 6,
      mobile: true,
      saveData: true,
    });
    expect(getContext).toHaveBeenCalledWith('webgl2');
    expect(loseContext).toHaveBeenCalledTimes(1);
  });

  it('reads a context it is given, and keeps it (the hero renders with it)', () => {
    const loseContext = vi.fn();
    const gl = {
      RENDERER: 1,
      getParameter: () => 'NVIDIA GeForce',
      getExtension: (name: string) => (name === 'WEBGL_lose_context' ? { loseContext } : null),
    } as unknown as WebGL2RenderingContext;
    const createElement = vi.fn();
    const win = { document: { createElement }, navigator: {} } as unknown as Window;

    expect(readDeviceInfo(win, gl)).toMatchObject({ webgl2: true, renderer: 'NVIDIA GeForce' });
    expect(createElement).not.toHaveBeenCalled();
    expect(loseContext).not.toHaveBeenCalled();
    // A canvas with no WebGL2 gives null: no WebGL2, and no throwaway context either.
    expect(readDeviceInfo(win, null)).toMatchObject({ webgl2: false, renderer: '' });
    expect(createElement).not.toHaveBeenCalled();
  });

  it('keeps available facts when a browser blocks other probes', () => {
    const win = {
      get document() { throw new Error('Blocked'); },
      navigator: {
        get deviceMemory() { throw new Error('Blocked'); },
        userAgent: 'Mozilla/5.0 (iPad)',
        hardwareConcurrency: 8,
      },
    } as unknown as Window;
    expect(readDeviceInfo(win)).toMatchObject({
      webgl2: false, renderer: '', mobile: true, cores: 8, saveData: false,
    });
  });

  it.each([
    [true, 768, true],
    [false, 768, false],
    [true, 1200, false],
  ] as const)('checks coarse pointer %s together with screen height %i', (coarse, height, mobile) => {
    const win = {
      navigator: { userAgent: 'Desktop' },
      matchMedia: (query: string) => ({ matches: query === '(pointer: coarse)' && coarse }),
      screen: { width: 1600, height },
    } as unknown as Window;
    expect(readDeviceInfo(win).mobile).toBe(mobile);
  });
});

describe('lighter models for the lite tier', () => {
  it('lists exactly the lighter copies that exist', async () => {
    const { readdirSync } = await import('node:fs');
    const files = readdirSync('public/hero/models/lite').filter(f => f.endsWith('.glb')).map(f => f.replace('.glb', '')).sort();
    expect([...LIGHT_MODELS].sort()).toEqual(files);
    for (const id of files) expect(readdirSync('public/hero/models')).toContain(`${id}.glb`);
  });

  it('gives the lite tier the lighter copy and the full tier the original', () => {
    expect(modelUrl('jacaranda_tree', TIER_SETTINGS.lite)).toBe('/hero/models/lite/jacaranda_tree.glb');
    expect(modelUrl('jacaranda_tree', TIER_SETTINGS.full)).toBe('/hero/models/jacaranda_tree.glb');
    // (No lighter copy of the shrub: it was not worth it.)
    expect(modelUrl('shrub_02', TIER_SETTINGS.lite)).toBe('/hero/models/shrub_02.glb');
  });
});
