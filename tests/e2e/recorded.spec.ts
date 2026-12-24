import { expect, test, type Page } from '@playwright/test';
import { arrived } from './helpers';

// Recorded mode (src/recorded/): recordings of the page in place of the live 3D. A move is ONE clip (the cut, the flight, the arrival), with nothing else playing.

const visit = async (page: Page, mode: 'day' | 'night' | 'split') => {
  await page.addInitScript((m) => {
    localStorage.setItem('aj-ink-seen', '1');
    if (m === 'split') localStorage.removeItem('aj-portfolio-mode'); else localStorage.setItem('aj-portfolio-mode', m);
  }, mode);
  await page.goto('/?quality=recorded&debug');
  await expect(page.locator('[data-hero]')).toHaveAttribute('data-tier', 'recorded');
  await expect(page.locator('[data-hero]')).toHaveAttribute('data-ready', '', { timeout: 20_000 });
};
const playing = (page: Page, selector: string) => page.locator(selector).evaluateAll((all) => all.filter((v) => !(v as HTMLVideoElement).paused).length);
interface Played { kind: string; from: number; to: number; key: string; frames: number; unshown: number; firstFrame: number; lastFrame: number; startMs: number; landed?: boolean; gaps?: [atMs: number, frames: number][] }
interface Length { frames: number; landS: number }
interface Held { station: number; state: string; loops: string[]; clips: string[]; ready: string[] }
const moves = (page: Page) => page.evaluate(() => (window as unknown as { recordedMoves: Played[] }).recordedMoves);
const held = (page: Page) => page.evaluate(() => (window as unknown as { recordedState(): Held }).recordedState());
const stageReady = (page: Page) => page.waitForFunction(() => (window as unknown as { stageReady(): boolean }).stageReady(), null, { timeout: 20_000 });
/** Which videos play now: the opening's, the stops' loops, the moves' clips. */
const running = async (page: Page) => [await playing(page, 'video.recorded__hero'), await playing(page, '.recorded__set video'), await playing(page, 'video.recorded__move')];
/** The moves recorded so far (tracks.json). */
const recorded = async (page: Page): Promise<Record<string, Length>> =>
  (await (await page.request.get('/recorded/tracks.json')).json()).lengths ?? {};
/** Skips a test until every clip it plays has been recorded. */
const needs = async (page: Page, ...keys: string[]) => {
  const have = await recorded(page);
  const missing = keys.filter((key) => !have[key]);
  test.skip(missing.length > 0, `Not recorded yet: ${missing.join(', ')}`);
};
const go = (page: Page, id: string) => page.locator(`[data-stop-bar] a[href="#${id}"]`).click();
/** The stops' recordings that can be seen now ('day/stop-2.mp4'), the opening's and the moves' left out. */
const seen = (page: Page) => page.locator('.recorded__set video').evaluateAll((all) => all
  .filter((v) => v.checkVisibility({ visibilityProperty: true }) && Number(getComputedStyle(v).opacity) > 0.98)
  .map((v) => (v as HTMLVideoElement).src.split('/').slice(-2).join('/')));
/** Has the clip of a move that is not loaded ahead ready to play before it is asked for: how fast it loads is not what these tests are about. */
const prepare = (page: Page, from: number, to: number) =>
  page.evaluate(([a, b]) => (window as unknown as { recordedPrepare(from: number, to: number): Promise<void> }).recordedPrepare(a, b), [from, to]);
/** The last move played, once it is written down: that is a moment after its clip has ended. */
const lastMove = async (page: Page, expected: Partial<Played>) => {
  await expect.poll(async () => (await moves(page)).at(-1) ?? {}).toMatchObject(expected);
  return (await moves(page)).at(-1)!;
};
/**
 * The clip was shown to its end. By the browser's own count of frames shown: the page hears
 * of fewer, as the book comes in while the clip still plays.
 */
const shownWhole = (played: Played, length: Length) => {
  expect(played.unshown).toBeLessThanOrEqual(length.frames * 0.08);
  expect(played.frames).toBeGreaterThan(length.frames * 0.6);
  expect(played.frames).toBeLessThanOrEqual(length.frames);
  // From its start to its end: not joined part-way in, and not cut off before its last frames.
  // (The page hears of most frames, not of every one: hence the few frames' leeway.)
  expect(played.firstFrame).toBeLessThanOrEqual(6);
  expect(played.lastFrame).toBeGreaterThanOrEqual(length.frames - 8);
};
/** As in stage.ts: how long a move waits for its clip, and the dissolve that stands in for it (ms). */
const CLIP_GRACE_MS = 1500;
const CROSS_MS = 700;
const toggle = (page: Page) => page.locator('[data-daynight="toggle"]').click();
/** At a stop, at rest: its loop plays alone. */
const restAt = async (page: Page, id: string) => {
  await arrived(page, id);
  await expect.poll(() => running(page), { timeout: 15_000 }).toEqual([0, 1, 0]);
};
/** A visit already at the first stop. */
const atStealth = async (page: Page, mode: 'day' | 'night') => {
  await visit(page, mode);
  await stageReady(page);
  await go(page, 'stealth');
  await restAt(page, 'stealth');
};
const shownStop = (page: Page) => page.locator('[data-stop][data-shown]');

test('recorded mode plays the first move and the way back as one clip each, without WebGL', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'Recorded mode is for desktop screens.');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const have = await recorded(page);
  await visit(page, 'day');
  await expect(page.locator('html')).toHaveAttribute('data-stops', '');
  await expect(page.locator('[data-hero-canvas]')).toBeHidden();
  // Only the chosen look's opening is downloaded, and it plays.
  await expect(page.locator('video.recorded__hero')).toHaveCount(1);
  await expect.poll(() => playing(page, 'video.recorded__hero')).toBe(1);
  await page.waitForFunction(() => (window as unknown as { stageReady(): boolean }).stageReady(), null, { timeout: 20_000 });

  // The move: one clip; the opening and the stop's loop wait; no live cut is drawn.
  await page.locator('[data-stop-bar] a[href="#stealth"]').click();
  await expect(page.locator('html')).toHaveAttribute('data-stage', 'opening');
  expect(await playing(page, 'video.recorded__hero')).toBe(0);
  expect(await playing(page, '.recorded__set video')).toBe(0);
  // (The clip appears on its first frame and plays once it is fully there: a tenth of a
  // second.) While it plays, nothing else does.
  const all = async () => [await playing(page, 'video.recorded__hero'), await playing(page, '.recorded__set video'), await playing(page, 'video.recorded__move')];
  await expect.poll(all, { timeout: 2000 }).toEqual([0, 0, 1]);
  await expect(page.locator('.hero.cut')).toHaveCount(0);
  await expect(page.locator('#stealth')).not.toHaveAttribute('data-shown', '');
  // The book appears once the clip has landed, then opens.
  await arrived(page, 'stealth');
  await expect(page.locator('html')).toHaveAttribute('data-stage', 'world');
  await expect(page.locator('#stealth [data-book]')).toHaveAttribute('data-open', '', { timeout: 15_000 });
  // The clip has handed over to the stop's loop, and only that plays.
  await expect.poll(() => playing(page, '.recorded__set--day video[loop]')).toBe(1);
  await expect.poll(() => playing(page, 'video.recorded__move')).toBe(0);
  expect(await playing(page, 'video.recorded__hero')).toBe(0);
  // The text's two layers are out of sight (kept drawn, all but invisible, for the way back).
  await expect.poll(() => page.locator('.hero.slices').evaluate((el) => {
    const halves = [...el.querySelectorAll<HTMLElement>('.slices__half')];
    return (el as HTMLElement).hidden || (halves.length === 2 && halves.every((half) => Number(getComputedStyle(half).opacity) < 0.01));
  })).toBe(true);
  const to = await lastMove(page, { kind: 'to', from: 0, to: 1, key: have['day/m-0-1'] ? 'day/m-0-1' : 'day/to-1' });
  expect(to.frames).toBeGreaterThan(60);
  // (It started within half a second of the click, slow test machines included.)
  expect(to.startMs).toBeLessThan(500);
  // The book stands on the scene, clear of the bar, inside the screen.
  const book = (await page.locator('#stealth .book__stage').boundingBox())!;
  const size = page.viewportSize()!;
  expect(book.x).toBeGreaterThanOrEqual(0);
  expect(book.x + book.width).toBeLessThanOrEqual(size.width);
  expect(book.y).toBeGreaterThan(60);

  // The way back: one clip again, landing on the opening's loop.
  const back = have['day/m-1-0'] ? 'day/m-1-0' : 'day/back-1';
  await expect.poll(async () => (await held(page)).ready).toContain(back);
  await page.waitForTimeout(1500);
  await page.keyboard.press('Home');
  await expect(page.locator('html')).toHaveAttribute('data-stage', 'closing');
  expect(await playing(page, '.recorded__set video')).toBe(0);
  await arrived(page, 'top');
  await expect(page.locator('html')).toHaveAttribute('data-stage', 'hero');
  await expect.poll(() => playing(page, 'video.recorded__hero')).toBe(1);
  await expect.poll(() => playing(page, 'video.recorded__move')).toBe(0);
  await expect(page.locator('.recorded__world')).not.toHaveAttribute('data-on', '');
  await lastMove(page, { kind: 'back', from: 1, to: 0, key: back });

  // Fast clicking: on, back at once, on again, another stop, home.
  await page.locator('[data-stop-bar] a[href="#stealth"]').click();
  await page.waitForTimeout(300);
  await page.keyboard.press('Home');
  await page.waitForTimeout(200);
  await page.locator('[data-stop-bar] a[href="#stealth"]').click();
  await page.waitForTimeout(400);
  await page.locator('[data-stop-bar] a[href="#aurora"]').click();
  await arrived(page, 'aurora');
  // Only the stop's loop plays (nothing at all while it has only its still).
  const loops = Object.keys(have).some((key) => /\/m-(2-|\d-2)/.test(key));
  await expect.poll(() => running(page)).toEqual([0, loops ? 1 : 0, 0]);
  await page.keyboard.press('Home');
  await arrived(page, 'top');
  await expect.poll(() => playing(page, 'video.recorded__hero')).toBe(1);
  expect(await page.evaluate(() => !!document.querySelector('canvas[data-hero-canvas]')?.getAttribute('data-engine'))).toBe(false);
  expect(errors).toEqual([]);
});

test('recorded mode: night sweeps in at a stop and on the opening; the first visit plays one split opening', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'Recorded mode is for desktop screens.');
  await visit(page, 'split');
  // One video for the half-day, half-night opening.
  await expect(page.locator('video.recorded__hero')).toHaveCount(1);
  await expect(page.locator('video.recorded__hero--split')).toHaveCount(1);
  await expect.poll(() => playing(page, 'video.recorded__hero')).toBe(1);
  await page.waitForFunction(() => (window as unknown as { stageReady(): boolean }).stageReady(), null, { timeout: 20_000 });
  await page.locator('[data-stop-bar] a[href="#stealth"]').click();
  await arrived(page, 'stealth');
  await expect.poll(async () => (await moves(page)).at(-1)?.key ?? '').toMatch(/^split\/(to-1|m-0-1)-(day|night)$/);
  // Night at the stop: the other theme's loop, uncovered by the sweep; then only it plays.
  const before = await page.locator('html').getAttribute('data-theme');
  await page.locator('[data-daynight="toggle"]').click();
  await expect(page.locator('html')).not.toHaveAttribute('data-theme', before ?? '');
  await expect(page.locator('.recorded__set')).toHaveCount(2);
  await expect.poll(() => playing(page, '.recorded__set video'), { timeout: 8000 }).toBe(1);
  // Back on the opening, in the look now chosen; the other look sweeps in on a click.
  await page.keyboard.press('Home');
  await arrived(page, 'top');
  await expect.poll(() => playing(page, 'video.recorded__hero')).toBe(1);
  await page.locator('[data-daynight="toggle"]').click();
  await expect.poll(() => playing(page, 'video.recorded__hero'), { timeout: 8000 }).toBe(1);
  await expect(page.locator('video.recorded__hero[data-on]')).toHaveCount(1, { timeout: 8000 });
});

test('recorded mode: the recorded cut runs through the name at common window sizes and zoom levels', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'Recorded mode is for desktop screens.');
  // (Zoom shrinks the window as the page sees it: 1920x945 at 125% is 1536x756.)
  for (const [width, height] of [[1920, 945], [1920, 1080], [1536, 756], [1366, 650], [1280, 720], [1280, 595], [2560, 1300], [1440, 780], [1745, 859]]) {
    await page.setViewportSize({ width, height });
    await visit(page, 'day');
    const got = await page.evaluate(async () => {
      const t = await (await fetch('/recorded/tracks.json')).json();
      const k = Math.max(innerWidth / t.width, innerHeight / t.height);
      const ox = (innerWidth - t.width * k) / 2; const oy = (innerHeight - t.height * k) / 2;
      const [x1, y1, x2, y2] = (t.lengths?.['day/m-0-1'] && t.moves['day/m-0-1'] || t.moves['day/to-1']).line.map((v: number, i: number) => v * k + (i % 2 ? oy : ox));
      const name = document.querySelector('[data-hero-name] .hero__title')!.getBoundingClientRect();
      // Where the line is at the name's left and right edges.
      const at = (x: number) => y1 + (y2 - y1) * (x - x1) / (x2 - x1);
      return { left: at(name.left), right: at(name.right), top: name.top, bottom: name.bottom };
    });
    // The cut crosses the name (it rises left to right)...
    const through = Math.max(got.left, got.right) > got.top && Math.min(got.left, got.right) < got.bottom;
    // ...except on very large windows, where the name stops growing with the picture: there
    // it passes within a few pixels under the name, through the line of text below it.
    if (width <= 1920) expect(through, `${width}x${height} ${JSON.stringify(got)}`).toBe(true);
    else expect(Math.min(got.left, got.right) - got.bottom, `${width}x${height}`).toBeLessThan(height * 0.02);
  }
});

test('recorded mode: the header out of sight stays drawn, and out of reach of the Tab key', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'Recorded mode is for desktop screens.');
  await visit(page, 'day');
  await expect(page.locator('html')).toHaveAttribute('data-stops', '');
  const header = page.locator('.site-header');
  await expect(header).toHaveAttribute('data-hidden', '');
  expect(await header.evaluate((el) => [getComputedStyle(el).visibility, (el as HTMLElement).inert])).toEqual(['visible', true]);
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => !!document.activeElement?.closest('.site-header'))).toBe(false);
  }
  // At a stop it is back, and within reach.
  await page.locator('[data-stop-bar] a[href="#stealth"]').click();
  await arrived(page, 'stealth');
  await expect(header).not.toHaveAttribute('data-hidden', '');
  expect(await header.evaluate((el) => (el as HTMLElement).inert)).toBe(false);
});

test('recorded mode: a visit forward is one clip a move, landing on each stop\'s own loop; the way back from the second stop too', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'Recorded mode is for desktop screens.');
  await needs(page, 'day/m-0-1', 'day/m-1-0', 'day/m-1-2', 'day/m-2-0', 'day/m-2-3');
  test.setTimeout(90_000);
  const have = await recorded(page);
  await visit(page, 'day');
  await stageReady(page);
  // At the opening only the first move and the loop it lands on are loaded.
  expect(await held(page)).toMatchObject({ station: 0, state: 'hero', loops: ['day/stop-1'], clips: ['day/m-0-1'] });

  const flights = [
    { id: 'stealth', kind: 'to', from: 0, to: 1, next: ['day/m-1-2', 'day/m-1-0'] },
    { id: 'aurora', kind: 'between', from: 1, to: 2, next: ['day/m-2-3', 'day/m-2-1'] },
  ];
  for (const { id, kind, from, to, next } of flights) {
    await go(page, id);
    // The clip plays alone, and the book is not there before it lands.
    await expect.poll(() => running(page), { timeout: 2000 }).toEqual([0, 0, 1]);
    await expect(page.locator(`#${id}`)).not.toHaveAttribute('data-shown', '');
    await expect(shownStop(page)).toHaveCount(0);
    await arrived(page, id);
    await expect(page.locator(`#${id} [data-book]`)).toHaveAttribute('data-open', '', { timeout: 15_000 });
    // Then the stop's loop plays alone.
    await expect.poll(() => running(page)).toEqual([0, 1, 0]);
    await expect.poll(() => page.locator('.recorded__set video:not([data-off])').evaluateAll((all) => all.map((v) => (v as HTMLVideoElement).currentSrc.split('/').pop()))).toEqual([`stop-${to}.mp4`]);
    const key = `day/m-${from}-${to}`;
    shownWhole(await lastMove(page, { kind, from, to, key }), have[key]);
    // What comes next is loaded, then the way one stop back, and the rest has been let go (the first stop keeps its own way in).
    await expect.poll(async () => (await held(page)).ready).toEqual(expect.arrayContaining(next));
    const now = await held(page);
    expect(now).toMatchObject({ station: to, state: 'world' });
    expect(now.clips.filter((k) => !next.includes(k))).toEqual(to === 1 ? ['day/m-0-1'] : []);
    expect([...now.loops].sort()).toEqual([`day/stop-${to}`, `day/stop-${to + 1}`]);
  }

  // The way from here to the opening is not loaded ahead: made ready, it is one clip like the others.
  await prepare(page, 2, 0);
  await page.keyboard.press('Home');
  await expect(page.locator('html')).toHaveAttribute('data-stage', 'closing');
  await expect.poll(() => running(page), { timeout: 2000 }).toEqual([0, 0, 1]);
  await expect(page.locator('.hero.cut:visible')).toHaveCount(0);
  await arrived(page, 'top');
  await expect.poll(() => running(page)).toEqual([1, 0, 0]);
  await lastMove(page, { kind: 'back', from: 2, to: 0, key: 'day/m-2-0' });
  expect(await moves(page)).toHaveLength(3);
});

test('recorded mode: a jump whose clip does not come shows the still once the wait is over, and never plays the flight afterwards', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'Recorded mode is for desktop screens.');
  await needs(page, 'day/m-0-1', 'day/m-1-4');
  // The clip is held back until the test lets it through, long after the jump.
  let release = () => {};
  const gate = new Promise<void>((resolve) => { release = resolve; });
  let asked = 0;
  await page.route('**/m-1-4.mp4', async (route) => {
    asked++;
    await gate;
    await route.continue().catch(() => undefined); // (the page has let the clip go by then)
  });
  await visit(page, 'day');
  await stageReady(page);
  await go(page, 'stealth');
  await arrived(page, 'stealth');
  await expect.poll(() => running(page)).toEqual([0, 1, 0]);
  expect(asked).toBe(0);
  await lastMove(page, { kind: 'to', from: 0, to: 1 });
  const before = (await moves(page)).length;

  // Any clip that plays from here on is noted, however briefly.
  await page.evaluate(() => {
    const seen: string[] = [];
    Object.assign(window, { clipsPlayed: seen });
    const note = () => {
      for (const v of document.querySelectorAll<HTMLVideoElement>('video.recorded__move')) if (!v.paused && !('off' in v.dataset)) seen.push(v.currentSrc);
      requestAnimationFrame(note);
    };
    note();
  });
  // (The wait and the dissolve take 2.2 s. The margin is for slow test machines, and still
  // well short of a visitor waiting for the clip, which never comes here.)
  const limit = CLIP_GRACE_MS + CROSS_MS + 2700;
  const start = Date.now();
  await go(page, 'skills');
  // The stop's still really is what can be seen, in full, once the wait and the dissolve are over.
  await expect.poll(() => seen(page), { timeout: limit, intervals: [100] }).toEqual(['day/stop-4.mp4']);
  await expect(page.locator('#skills')).toHaveAttribute('data-shown', '', { timeout: limit });
  expect(Date.now() - start).toBeLessThan(limit);
  expect(asked).toBe(1);
  expect((await held(page)).station).toBe(4);
  await arrived(page, 'skills');
  await expect.poll(() => running(page)).toEqual([0, 1, 0]);
  release();
  await page.waitForTimeout(2000);
  expect(await seen(page)).toEqual(['day/stop-4.mp4']);
  expect(await page.evaluate(() => (window as unknown as { clipsPlayed: string[] }).clipsPlayed)).toEqual([]);
  expect(await moves(page)).toHaveLength(before);
  expect((await held(page)).clips).not.toContain('day/m-1-4');
  expect(await running(page)).toEqual([0, 1, 0]);
});

test('recorded mode: the same jump plays its flight when the clip can be had', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'Recorded mode is for desktop screens.');
  await needs(page, 'day/m-0-1', 'day/m-1-4');
  await visit(page, 'day');
  await stageReady(page);
  await go(page, 'stealth');
  await arrived(page, 'stealth');
  await expect.poll(() => running(page)).toEqual([0, 1, 0]);
  await prepare(page, 1, 4);
  await go(page, 'skills');
  await expect.poll(() => running(page), { timeout: 2000 }).toEqual([0, 0, 1]);
  await expect(page.locator('#skills')).not.toHaveAttribute('data-shown', '');
  await arrived(page, 'skills');
  await expect.poll(() => running(page)).toEqual([0, 1, 0]);
  await lastMove(page, { kind: 'between', from: 1, to: 4, key: 'day/m-1-4' });
});

test('recorded mode: every move and every stop has its recording, day and night', async ({ request }) => {
  // (Never skipped: were tracks.json to lose its list of moves, the tests above would all
  // skip themselves and the page would quietly go back to stills.)
  const tracks = await (await request.get('/recorded/tracks.json')).json();
  let folder = '/recorded';
  const there = async (file: string) => {
    const answer = await request.fetch(`${folder}/${file}`, { method: 'HEAD' });
    expect(answer.status(), `${folder}/${file}`).toBe(200);
  };
  const wanted: string[] = [];
  for (const theme of ['day', 'night']) {
    for (let from = 0; from <= 5; from++) for (let to = 0; to <= 5; to++) if (from !== to) wanted.push(`${theme}/m-${from}-${to}`);
    for (let n = 1; n <= 5; n++) wanted.push(`split/m-0-${n}-${theme}`, `split/m-${n}-0-${theme}`);
  }
  expect(wanted).toHaveLength(80);
  if (!Object.keys(tracks.lengths ?? {}).length) {
    // (Only while there is no recorded move at all: clips without their list are the very
    // thing this test is here for.)
    const unlisted: string[] = [];
    for (const key of wanted) if ((await request.fetch(`/recorded/${key}.mp4`, { method: 'HEAD' })).ok()) unlisted.push(key);
    expect(unlisted, 'recorded, but tracks.json has no lengths').toEqual([]);
    // Before the moves are recorded: the opening and the first stop, under their old names.
    const old = ['day/to-1', 'day/back-1', 'night/to-1', 'night/back-1', 'split/to-1-day', 'split/to-1-night', 'split/back-1-day', 'split/back-1-night'];
    expect(Object.keys(tracks.moves)).toEqual(expect.arrayContaining(old));
    for (const key of old) await there(`${key}.mp4`);
    for (const theme of ['day', 'night']) await there(`${theme}/stop-1.mp4`);
    return;
  }
  expect(wanted.filter((key) => !(tracks.lengths[key]?.frames > 0 && tracks.lengths[key]?.landS > 0))).toEqual([]);
  // (With the opening at one end, its text needs the cut's halves too.)
  expect(wanted.filter((key) => /m-0-|-0(-|$)/.test(key) && !tracks.moves[key])).toEqual([]);
  // Both sets: the full-size one, and the smaller one that smaller windows are given
  // (these tests' own window among them: folderFor in plan.ts).
  expect(tracks.small, 'the smaller set is announced in tracks.json').toBe(true);
  for (folder of ['/recorded', '/recorded/small']) {
    for (const key of wanted) await there(`${key}.mp4`);
    for (const theme of ['day', 'night', 'split']) await there(`${theme}/hero.mp4`);
    for (const theme of ['day', 'night']) {
      for (let n = 1; n <= 5; n++) {
        await there(`${theme}/stop-${n}.mp4`);
        await there(`${theme}/stop-${n}.webp`);
        expect(tracks.clips[`stop-${n}`]?.anchor, `stop-${n}`).toHaveLength(4);
      }
    }
  }
});

test('recorded mode: a wide window plays the full-size recordings, a smaller one the smaller set', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'Recorded mode is for desktop screens.');
  await needs(page, 'day/m-0-1');
  const lengths = await recorded(page);
  const sources = () => page.locator('video[class^="recorded__"]').evaluateAll((all) => all.map((v) => new URL((v as HTMLVideoElement).currentSrc || (v as HTMLVideoElement).src, location.href).pathname).filter((p) => p.endsWith('.mp4')));
  for (const [width, small] of [[1920, false], [1366, true]] as const) {
    await page.setViewportSize({ width, height: 900 });
    await atStealth(page, 'day');
    shownWhole(await lastMove(page, { kind: 'to', key: 'day/m-0-1' }), lengths['day/m-0-1']);
    const used = await sources();
    expect(used.length).toBeGreaterThan(0);
    expect(used.filter((p) => p.startsWith('/recorded/small/') !== small), `at ${width} px`).toEqual([]);
  }
});

test('recorded mode: a wide window on a slow connection plays the smaller set', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'Recorded mode is for desktop screens.');
  await needs(page, 'day/m-0-1');
  // (What the browser says of the connection, set for the test.)
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'connection', {
    configurable: true,
    get: () => ({ effectiveType: '3g', saveData: false, addEventListener() { /* never changes */ }, removeEventListener() { /* nothing to remove */ } }),
  }));
  await page.setViewportSize({ width: 1920, height: 900 });
  await visit(page, 'day');
  await go(page, 'stealth');
  await restAt(page, 'stealth');
  const used = await page.locator('video[class^="recorded__"]').evaluateAll((all) => all.map((v) => new URL((v as HTMLVideoElement).currentSrc || (v as HTMLVideoElement).src, location.href).pathname).filter((p) => p.endsWith('.mp4')));
  expect(used.length).toBeGreaterThan(0);
  expect(used.filter((p) => !p.startsWith('/recorded/small/'))).toEqual([]);
  // The stills come from the same set: a film taking over from its still changes nothing.
  const stills = await page.evaluate(() => performance.getEntriesByType('resource').map((e) => new URL(e.name).pathname).filter((p) => /\/recorded\/.*\.webp$/.test(p)));
  expect(stills.filter((p) => !p.startsWith('/recorded/small/'))).toEqual([]);
});

test('recorded mode: at night the move on plays the night\'s clip', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'Recorded mode is for desktop screens.');
  await needs(page, 'night/m-0-1', 'night/m-1-2');
  const have = await recorded(page);
  await atStealth(page, 'night');
  await lastMove(page, { kind: 'to', key: 'night/m-0-1' });
  await expect.poll(async () => (await held(page)).ready).toContain('night/m-1-2');
  await go(page, 'aurora');
  await expect.poll(() => running(page), { timeout: 2000 }).toEqual([0, 0, 1]);
  await restAt(page, 'aurora');
  shownWhole(await lastMove(page, { kind: 'between', from: 1, to: 2, key: 'night/m-1-2' }), have['night/m-1-2']);
  expect(await seen(page)).toEqual(['night/stop-2.mp4']);
});

test('recorded mode: day and night at the second stop, at rest: both loops while it sweeps, then one', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'Recorded mode is for desktop screens.');
  await needs(page, 'day/m-0-1', 'day/m-1-2', 'night/m-1-2');
  await atStealth(page, 'day');
  await expect.poll(async () => (await held(page)).ready).toContain('day/m-1-2');
  await go(page, 'aurora');
  await restAt(page, 'aurora');
  await toggle(page);
  await expect.poll(async () => (await running(page))[1], { timeout: 5000, intervals: [50] }).toBe(2);
  await expect.poll(() => running(page), { timeout: 8000 }).toEqual([0, 1, 0]);
  await expect.poll(() => seen(page)).toEqual(['night/stop-2.mp4']);
  expect(await page.locator('.recorded__world').evaluate((el) => (el as HTMLElement).style.getPropertyValue('--world-seam'))).toMatch(/^-/);
});

test('recorded mode: day and night during a flight lands on the new theme\'s loop', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'Recorded mode is for desktop screens.');
  await needs(page, 'day/m-0-1', 'day/m-1-2', 'night/m-1-2');
  await atStealth(page, 'day');
  await expect.poll(async () => (await held(page)).ready).toContain('day/m-1-2');
  await go(page, 'aurora');
  await expect.poll(() => running(page), { timeout: 2000, intervals: [50] }).toEqual([0, 0, 1]);
  await toggle(page);
  // (The flight is not cut short, and nothing else starts under it.)
  expect(await running(page)).toEqual([0, 0, 1]);
  await restAt(page, 'aurora');
  await expect.poll(() => seen(page)).toEqual(['night/stop-2.mp4']);
  await lastMove(page, { kind: 'between', key: 'day/m-1-2' });
});

test('recorded mode: a move asked for in mid-flight flies on from where that flight was going', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'Recorded mode is for desktop screens.');
  await needs(page, 'day/m-0-1', 'day/m-1-2', 'day/m-2-3', 'day/m-2-0');
  await atStealth(page, 'day');
  await expect.poll(async () => (await held(page)).ready).toContain('day/m-1-2');
  await prepare(page, 2, 3);
  await go(page, 'aurora');
  await expect.poll(() => running(page), { timeout: 2000, intervals: [50] }).toEqual([0, 0, 1]);
  await go(page, 'java-marking-system');
  await restAt(page, 'java-marking-system');
  const second = await lastMove(page, { kind: 'between', from: 2, to: 3, key: 'day/m-2-3' });
  expect(await seen(page)).toEqual(['day/stop-3.mp4']);
  // The flight that was in the air was not cut short: it had landed when the next one took
  // over, and that one was played from its start to its end.
  const lengths = await recorded(page);
  const first = (await moves(page)).find((m) => m.key === 'day/m-1-2')!;
  expect(first).toMatchObject({ kind: 'followed', landed: true });
  expect(first.lastFrame).toBeGreaterThanOrEqual(Math.round(lengths['day/m-1-2'].landS * 60) - 2);
  shownWhole(second, lengths['day/m-2-3']);
});

test('recorded mode: Home in mid-flight goes back to the opening', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'Recorded mode is for desktop screens.');
  await needs(page, 'day/m-0-1', 'day/m-1-2', 'day/m-2-0');
  await atStealth(page, 'day');
  await expect.poll(async () => (await held(page)).ready).toContain('day/m-1-2');
  await prepare(page, 2, 0);
  await go(page, 'aurora');
  await expect.poll(() => running(page), { timeout: 2000, intervals: [50] }).toEqual([0, 0, 1]);
  // (On the bar's own links Home is the bar's key, for its first link: the page has it elsewhere.)
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('Home');
  await arrived(page, 'top');
  await expect.poll(() => running(page)).toEqual([1, 0, 0]);
  await expect(page.locator('.recorded__world')).not.toHaveAttribute('data-on', '');
  await expect(shownStop(page)).toHaveCount(0);
  await lastMove(page, { kind: 'back', from: 2, to: 0, key: 'day/m-2-0' });
  // (The flight to Aurora was not cut short for it.)
  expect((await moves(page)).find((m) => m.key === 'day/m-1-2')).toMatchObject({ kind: 'followed', landed: true });
});

test('recorded mode: with Save-Data no clip is fetched until a move asks for it', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'Recorded mode is for desktop screens.');
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'connection', { configurable: true, get: () => ({ saveData: true, effectiveType: '4g' }) });
  });
  const asked: string[] = [];
  page.on('request', (r) => { const clip = /\/((?:day|night|split)\/(?:m-\d-\d|to-1|back-1)[^/]*)\.mp4/.exec(r.url()); if (clip) asked.push(clip[1]); });
  await visit(page, 'day');
  await expect.poll(() => playing(page, 'video.recorded__hero')).toBe(1);
  await page.waitForTimeout(2000);
  expect(asked).toEqual([]);
  expect(await held(page)).toMatchObject({ station: 0, clips: [], loops: [] });
  // The move is not held back for its clip, and only that clip is asked for.
  await go(page, 'stealth');
  await restAt(page, 'stealth');
  await expect.poll(() => seen(page)).toEqual(['day/stop-1.mp4']);
  await page.waitForTimeout(3000);
  expect(asked.filter((key) => !/^day\/(m-0-1|to-1)$/.test(key))).toEqual([]);
  expect((await held(page)).loops).toEqual(['day/stop-1']);
});

test('recorded mode: the first move does not wait long for a late clip: the page\'s own cut goes to the stop\'s still', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'Recorded mode is for desktop screens.');
  await needs(page, 'day/m-0-1');
  // The first move's clip is held back until the test lets it through, long after the move.
  let release = () => {};
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/day/m-0-1.mp4', async (route) => {
    await gate;
    await route.continue().catch(() => undefined); // (the page may have let the clip go by then)
  });
  await visit(page, 'day');
  await expect.poll(() => playing(page, 'video.recorded__hero')).toBe(1);
  const start = Date.now();
  await go(page, 'stealth');
  // As in stage.ts: 3 s for the clip at most (WAIT_MAX), the usual 0.6 s, then the cut itself.
  // (The margin is for slow test machines: the wait used to be 15 s.)
  await expect(page.locator('#stealth')).toHaveAttribute('data-shown', '', { timeout: 9000 });
  expect(Date.now() - start).toBeLessThan(9000);
  await restAt(page, 'stealth');
  expect(await seen(page)).toEqual(['day/stop-1.mp4']);
  release();
  await page.waitForTimeout(1500);
  // The clip that came too late is never played over the stop.
  expect((await moves(page)).filter((m) => m.kind === 'to')).toEqual([]);
  expect(await running(page)).toEqual([0, 1, 0]);
});

test('recorded mode: night chosen on the opening before its loop can be had: the day loop does not stay on show', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'Recorded mode is for desktop screens.');
  let release = () => {};
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/night/hero.mp4', async (route) => {
    await gate;
    await route.continue().catch(() => undefined);
  });
  await visit(page, 'day');
  await expect.poll(() => playing(page, 'video.recorded__hero')).toBe(1);
  await expect(page.locator('video.recorded__hero--day')).toHaveCSS('opacity', '1');
  // (The keyboard: a pointer resting on the switch fetches the other look ahead.)
  await page.locator('[data-daynight="toggle"]').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'night');
  // The day loop fades away over the stills, which sweep to night: it is gone well before
  // the night loop is there, and no longer playing.
  await expect(page.locator('video.recorded__hero--day')).toHaveCSS('opacity', '0', { timeout: 2500 });
  // (The night loop has been told to play and waits for its data: it is not what is meant here.)
  await expect.poll(() => page.locator('video.recorded__hero--day').evaluate((v) => (v as HTMLVideoElement).paused), { timeout: 2500 }).toBe(true);
  await expect(page.locator('img.hero__fallback-night')).toBeVisible();
  release();
  // Once it can play, the night loop comes on, alone.
  await expect(page.locator('video.recorded__hero--night[data-on]')).toHaveCount(1, { timeout: 15_000 });
  await expect.poll(() => playing(page, 'video.recorded__hero'), { timeout: 8000 }).toBe(1);
  await expect(page.locator('video.recorded__hero[data-on]')).toHaveCount(1);
});

for (const how of ['a slow connection', 'reduced motion'] as const) {
  test(`recorded mode: begun at a stop with ${how}, the opening's loop is fetched on the way back, and plays`, async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'Recorded mode is for desktop screens.');
    if (how === 'reduced motion') await page.emulateMedia({ reducedMotion: 'reduce' });
    else await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'connection', {
      configurable: true,
      get: () => ({ effectiveType: '3g', saveData: false, addEventListener() { /* never changes */ }, removeEventListener() { /* nothing to remove */ } }),
    }));
    const openings: string[] = [];
    page.on('request', (r) => { if (/\/hero\.mp4/.test(r.url())) openings.push(new URL(r.url()).pathname); });
    await page.addInitScript(() => { localStorage.setItem('aj-ink-seen', '1'); localStorage.setItem('aj-portfolio-mode', 'day'); });
    await page.goto('/?quality=recorded&debug#stealth');
    await expect(page.locator('[data-hero]')).toHaveAttribute('data-tier', 'recorded');
    await restAt(page, 'stealth');
    await page.waitForTimeout(2500);
    // At the stop the opening's film is not wanted yet.
    expect(openings).toEqual([]);
    await page.keyboard.press('Home');
    await expect.poll(async () => (await held(page)).station, { timeout: 15_000 }).toBe(0);
    // Back on the opening its own loop comes, and is the one on show.
    await expect.poll(() => playing(page, 'video.recorded__hero'), { timeout: 15_000 }).toBe(1);
    await expect(page.locator('video.recorded__hero--day')).toHaveAttribute('data-on', /.*/, { timeout: 10_000 });
    expect(openings.length).toBeGreaterThan(0);
  });
}

test('recorded mode: the way one stop back is fetched after what the next move needs, and going back plays its flight', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'Recorded mode is for desktop screens.');
  await needs(page, 'day/m-0-1', 'day/m-1-2', 'day/m-2-3', 'day/m-2-1');
  const have = await recorded(page);
  const asked: string[] = [];
  page.on('request', (r) => { const m = /\/recorded\/(?:small\/)?(.+)\.mp4$/.exec(new URL(r.url()).pathname); if (m && !asked.includes(m[1])) asked.push(m[1]); });
  await atStealth(page, 'day');
  await go(page, 'aurora');
  await restAt(page, 'aurora');
  await expect.poll(async () => (await held(page)).ready).toEqual(expect.arrayContaining(['day/m-2-3', 'day/m-2-1']));
  // The next stop's clip and loop were asked for before the way back.
  expect(asked.indexOf('day/m-2-3')).toBeGreaterThanOrEqual(0);
  expect(asked.indexOf('day/stop-3')).toBeGreaterThanOrEqual(0);
  expect(asked.indexOf('day/m-2-1')).toBeGreaterThan(asked.indexOf('day/m-2-3'));
  expect(asked.indexOf('day/m-2-1')).toBeGreaterThan(asked.indexOf('day/stop-3'));
  // One stop back: its flight, at once, and whole.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const pressed = Date.now();
  await page.keyboard.press('ArrowUp');
  await expect.poll(() => running(page), { timeout: 2000, intervals: [50] }).toEqual([0, 0, 1]);
  // (From the key itself: well inside the time a clip that was not there would be waited for.)
  expect(Date.now() - pressed).toBeLessThan(1000);
  await restAt(page, 'stealth');
  const back = await lastMove(page, { kind: 'between', from: 2, to: 1, key: 'day/m-2-1' });
  shownWhole(back, have['day/m-2-1']);
});

test('recorded mode: a jump whose clip comes a second late still plays its flight: the page answers at once and the scene goes on moving', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'Recorded mode is for desktop screens.');
  await needs(page, 'day/m-0-1', 'day/m-1-4');
  const have = await recorded(page);
  await page.route('**/day/m-1-4.mp4', async (route) => {
    await new Promise((done) => setTimeout(done, 1000));
    await route.continue().catch(() => undefined);
  });
  await atStealth(page, 'day');
  await page.waitForTimeout(1500);
  await go(page, 'skills');
  // At once: the bar marks the stop asked for and the stop being left lets its content go...
  await expect(page.locator('[data-stop-bar] a[href="#skills"]')).toHaveAttribute('aria-current', /.+/, { timeout: 400 });
  await expect(page.locator('#stealth')).not.toHaveAttribute('data-shown', '', { timeout: 400 });
  // ...while the scene it is in plays on: no clip yet, no still brought in.
  await page.waitForTimeout(300);
  expect(await running(page)).toEqual([0, 1, 0]);
  expect(await seen(page)).toEqual(['day/stop-1.mp4']);
  // Then the flight, from its first frame to its last, and the stop.
  await expect.poll(() => running(page), { timeout: 3000, intervals: [50] }).toEqual([0, 0, 1]);
  await restAt(page, 'skills');
  const flight = await lastMove(page, { kind: 'between', from: 1, to: 4, key: 'day/m-1-4' });
  const length = have['day/m-1-4'];
  expect(flight.firstFrame).toBeLessThanOrEqual(6);
  expect(flight.lastFrame).toBeGreaterThanOrEqual(length.frames - 8);
  // Starting late costs it nothing in the air: no frame left out before the camera arrives.
  // (As the stop's plaques come in, at the landing, a few frames go by unshown on a busy test
  // machine, late clip or not: those are not what this is about.)
  const inTheAir = (flight.gaps ?? []).filter(([atMs]) => atMs < length.landS * 1000 - 400).reduce((sum, [, frames]) => sum + frames, 0);
  expect(inTheAir).toBeLessThanOrEqual(3);
});

test('recorded mode: the pointer on a stop\'s name fetches that jump\'s clip, and the jump then starts at once', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'Recorded mode is for desktop screens.');
  await needs(page, 'day/m-0-1', 'day/m-1-5');
  await atStealth(page, 'day');
  await expect.poll(async () => (await held(page)).ready).toContain('day/m-1-2');
  expect((await held(page)).clips).not.toContain('day/m-1-5');
  await page.locator('[data-stop-bar] a[href="#contact"]').hover();
  await expect.poll(async () => (await held(page)).ready, { timeout: 5000 }).toContain('day/m-1-5');
  const clicked = Date.now();
  await go(page, 'contact');
  await expect.poll(() => running(page), { timeout: 2000, intervals: [50] }).toEqual([0, 0, 1]);
  // (From the click itself: well inside the time a clip that was not there would be waited for.)
  expect(Date.now() - clicked).toBeLessThan(1000);
  await restAt(page, 'contact');
  await lastMove(page, { kind: 'between', from: 1, to: 5, key: 'day/m-1-5' });
});

test('recorded mode: the pointer resting on a name during a flight has that jump made ready once the flight is over', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'Recorded mode is for desktop screens.');
  await needs(page, 'day/m-0-1', 'day/m-1-2', 'day/m-2-5');
  await atStealth(page, 'day');
  await expect.poll(async () => (await held(page)).ready).toContain('day/m-1-2');
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => running(page), { timeout: 2000, intervals: [50] }).toEqual([0, 0, 1]);
  // In mid-flight the pointer comes to rest on another stop's name: nothing is fetched for it while the clip plays.
  await page.locator('[data-stop-bar] a[href="#contact"]').hover();
  await page.waitForTimeout(300);
  expect(await running(page)).toEqual([0, 0, 1]);
  expect((await held(page)).clips).not.toContain('day/m-2-5');
  await restAt(page, 'aurora');
  await expect.poll(async () => (await held(page)).ready, { timeout: 5000 }).toContain('day/m-2-5');
});

test('recorded mode: a name that was clicked, and that the pointer has left, is not aimed at again at the stops after it', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'Recorded mode is for desktop screens.');
  await needs(page, 'day/m-0-1', 'day/m-1-2', 'day/m-2-3', 'day/m-3-2', 'day/m-3-1');
  await visit(page, 'day');
  await stageReady(page);
  // The name is clicked (the stop's heading has the focus once the page is there), and the pointer goes elsewhere.
  await go(page, 'stealth');
  await restAt(page, 'stealth');
  await expect(page.locator('[data-stop-bar] a[href="#stealth"]')).not.toBeFocused();
  await page.mouse.move(600, 500);
  for (const id of ['aurora', 'java-marking-system']) {
    await expect.poll(async () => (await held(page)).ready).toContain(id === 'aurora' ? 'day/m-1-2' : 'day/m-2-3');
    await page.keyboard.press('ArrowDown');
    await restAt(page, id);
  }
  // What is held there: the next move's clip and the way one stop back, and no jump to the name clicked long ago.
  await expect.poll(async () => (await held(page)).ready).toEqual(expect.arrayContaining(['day/m-3-4', 'day/m-3-2']));
  await page.waitForTimeout(500);
  expect((await held(page)).clips.sort()).toEqual(['day/m-3-2', 'day/m-3-4']);
});

test('recorded mode: a name the keyboard rests on is aimed at again at each stop, after what the next move needs', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'Recorded mode is for desktop screens.');
  await needs(page, 'day/m-0-1', 'day/m-1-2', 'day/m-2-3', 'day/m-2-5');
  const asked: string[] = [];
  page.on('request', (r) => { const m = /\/recorded\/(?:small\/)?(.+)\.mp4$/.exec(new URL(r.url()).pathname); if (m && !asked.includes(m[1])) asked.push(m[1]); });
  await atStealth(page, 'day');
  await expect.poll(async () => (await held(page)).ready).toContain('day/m-1-2');
  // The keyboard comes onto a name (Tab), and the page is moved on by the wheel. (On the bar's
  // names the arrow keys are the bar's own.)
  await page.locator('[data-stop-bar] a[href="#skills"]').focus();
  await page.keyboard.press('Tab');
  await expect(page.locator('[data-stop-bar] a[href="#contact"]')).toBeFocused();
  await expect.poll(async () => (await held(page)).ready, { timeout: 5000 }).toContain('day/m-1-5');
  await page.mouse.move(600, 500);
  await page.mouse.wheel(0, 280);
  await restAt(page, 'aurora');
  await expect(page.locator('[data-stop-bar] a[href="#contact"]')).toBeFocused();
  await expect.poll(async () => (await held(page)).ready, { timeout: 5000 }).toEqual(expect.arrayContaining(['day/m-2-3', 'day/m-2-5']));
  expect(asked.indexOf('day/m-2-5')).toBeGreaterThan(asked.indexOf('day/m-2-3'));
  expect(asked.indexOf('day/m-2-5')).toBeGreaterThan(asked.indexOf('day/stop-3'));
});
