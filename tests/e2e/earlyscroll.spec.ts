import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { arrived, live, started } from './helpers';

// Each test runs twice: on the live version, and on the recordings that a desktop with
// built-in graphics is given instead (there it is that version's code that is held back).
type Mode = 'live' | 'recorded';
const MODES: Mode[] = ['live', 'recorded'];
const name = (title: string, mode: Mode) => (mode === 'live' ? title : `recorded mode: ${title}`);
const address = (path: string, mode: Mode) => (mode === 'live' ? live(path) : path.replace(/^([^#]*)/, '$1?quality=recorded'));
const where = (mode: Mode, info: TestInfo) => test.skip(mode === 'recorded' && info.project.name !== 'desktop', 'Recorded mode is for desktop screens.');

// Until the journey mounts, the page scrolls like any other, and on a slow machine or
// connection that lasts long enough to scroll down and start reading. Here the 3D scene's
// code is held back, the visitor scrolls, and only then is it let through.
async function hold(page: Page, mode: Mode) {
  let release!: () => void;
  const held = new Promise<void>(done => { release = done; });
  await page.route(mode === 'live' ? /\/scene[.-].*\.js$/ : /\/stage[.-].*\.js$/, async route => {
    await held;
    await route.continue();
  });
  return release;
}

async function openHeld(page: Page, mode: Mode, path = '/') {
  const release = await hold(page, mode);
  await page.goto(address(path, mode));
  await page.locator('#contact').waitFor({ state: 'attached' });
  await expect(page.locator('html[data-stops]')).toHaveCount(0);
  return release;
}

for (const mode of MODES) {
  test(name('a visitor who scrolled down before the journey was ready starts at the stop they were reading', mode), async ({ page }, info) => {
    where(mode, info);
    const release = await openHeld(page, mode);
    // (At once: the page scrolls smoothly, and the journey must find the visitor already there.)
    await page.locator('#aurora').evaluate(el => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
    await expect.poll(() => page.evaluate(() => scrollY > innerHeight)).toBe(true);
    // (Still the plain page: the chapter is on screen, in the flow.)
    await expect(page.locator('#aurora h2').first()).toBeInViewport();
    await expect(page.locator('html[data-stops]')).toHaveCount(0);

    release();
    await started(page);
    await arrived(page, 'aurora');
    await expect(page.locator('#aurora [data-book]')).toHaveAttribute('data-open', '');
  });

  test(name('a visitor at the bottom of the page starts at the last stop', mode), async ({ page }, info) => {
    where(mode, info);
    const release = await openHeld(page, mode);
    await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
    await expect.poll(() => page.evaluate(() => scrollY > innerHeight)).toBe(true);
    release();
    await started(page);
    await arrived(page, 'contact');
  });

  test(name('a visitor still on the opening screen starts at the hero, as before', mode), async ({ page }, info) => {
    where(mode, info);
    const release = await openHeld(page, mode);
    await page.evaluate(() => scrollTo({ top: Math.round(innerHeight * 0.3), behavior: 'instant' }));
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
    release();
    await started(page);
    await arrived(page, 'top');
    await expect(page.locator('[data-stop][data-shown]')).toHaveCount(0);
  });

  test(name('an old link in the address does not throw back a visitor who has scrolled on by hand', mode), async ({ page }, info) => {
    where(mode, info);
    // The address names Stealth (a header link clicked on the plain page, a reload at that
    // stop); the visitor then goes on to the end of the page with a key before the journey is ready.
    const release = await openHeld(page, mode, '/#stealth');
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
    await page.keyboard.press('End');
    await expect.poll(() => page.evaluate(() => scrollY + innerHeight >= document.documentElement.scrollHeight - 2)).toBe(true);
    release();
    await started(page);
    await arrived(page, 'contact');
  });

  test(name('a link in the address still decides for a visitor who has not moved', mode), async ({ page }, info) => {
    where(mode, info);
    const release = await openHeld(page, mode, '/#aurora');
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
    release();
    await started(page);
    await arrived(page, 'aurora');
  });

  test(name('the very bottom of the page is the last stop in a tall window too', mode), async ({ page }, info) => {
    where(mode, info);
    const release = await openHeld(page, mode);
    // A window so tall that the last stop's top stays below its middle at the end of the page.
    const { width } = page.viewportSize()!;
    const last = await page.locator('#contact').evaluate(el => el.getBoundingClientRect().height);
    await page.setViewportSize({ width, height: Math.ceil(last * 2 + 300) });
    // (Asked again until it holds: the page takes a moment to lay itself out at the new size.)
    await expect.poll(() => page.evaluate(() => {
      scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
      return scrollY > 0 && document.querySelector('#contact')!.getBoundingClientRect().bottom <= innerHeight + 1;
    })).toBe(true);
    expect(await page.locator('#contact').evaluate(el => el.getBoundingClientRect().top > innerHeight / 2),
      'The last stop is past the middle anyway: this test checks nothing').toBe(true);
    release();
    await started(page);
    await arrived(page, 'contact');
  });

  test(name('a reload in the middle of the journey comes back to the same stop, though keys are pressed at the top while it loads', mode), async ({ page }, info) => {
    where(mode, info);
    await page.goto(address('/#aurora', mode));
    await started(page);
    await arrived(page, 'aurora');
    // The journey does not scroll the page, so the reload restores it at the top, the address
    // still naming Aurora. A key that scrolls nothing there must not send the visitor to the hero.
    const release = await hold(page, mode);
    await page.reload();
    await page.locator('#contact').waitFor({ state: 'attached' });
    await expect(page.locator('html[data-stops]')).toHaveCount(0);
    expect(await page.evaluate(() => scrollY), 'The reload did not come back at the top of the page').toBe(0);
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Home');
    expect(await page.evaluate(() => scrollY)).toBe(0);
    release();
    await started(page);
    await arrived(page, 'aurora');
  });
}
