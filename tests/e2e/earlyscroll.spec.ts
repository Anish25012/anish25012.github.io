import { expect, test, type Page } from '@playwright/test';
import { arrived, started } from './helpers';

// Until the journey mounts, the page scrolls like any other, and on a slow machine or
// connection that lasts long enough to scroll down and start reading. Here the 3D scene's
// code is held back, the visitor scrolls, and only then is it let through.
async function hold(page: Page) {
  let release!: () => void;
  const held = new Promise<void>(done => { release = done; });
  await page.route(/\/scene[.-].*\.js$/, async route => {
    await held;
    await route.continue();
  });
  return release;
}

async function openHeld(page: Page, path = '/') {
  const release = await hold(page);
  await page.goto(path);
  await page.locator('#contact').waitFor({ state: 'attached' });
  await expect(page.locator('html[data-stops]')).toHaveCount(0);
  return release;
}

test('a visitor who scrolled down before the journey was ready starts at the stop they were reading', async ({ page }) => {
  const release = await openHeld(page);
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

test('a visitor at the bottom of the page starts at the last stop', async ({ page }) => {
  const release = await openHeld(page);
  await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
  await expect.poll(() => page.evaluate(() => scrollY > innerHeight)).toBe(true);
  release();
  await started(page);
  await arrived(page, 'contact');
});

test('a visitor still on the opening screen starts at the hero, as before', async ({ page }) => {
  const release = await openHeld(page);
  await page.evaluate(() => scrollTo({ top: Math.round(innerHeight * 0.3), behavior: 'instant' }));
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
  release();
  await started(page);
  await arrived(page, 'top');
  await expect(page.locator('[data-stop][data-shown]')).toHaveCount(0);
});

test('an old link in the address does not throw back a visitor who has scrolled on by hand', async ({ page }) => {
  // The address names Stealth (a header link clicked on the plain page, a reload at that
  // stop); the visitor then goes on to the end of the page with a key before the journey is ready.
  const release = await openHeld(page, '/#stealth');
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
  await page.keyboard.press('End');
  await expect.poll(() => page.evaluate(() => scrollY + innerHeight >= document.documentElement.scrollHeight - 2)).toBe(true);
  release();
  await started(page);
  await arrived(page, 'contact');
});

test('a link in the address still decides for a visitor who has not moved', async ({ page }) => {
  const release = await openHeld(page, '/#aurora');
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
  release();
  await started(page);
  await arrived(page, 'aurora');
});

test('the very bottom of the page is the last stop in a tall window too', async ({ page }) => {
  const release = await openHeld(page);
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

test('a reload in the middle of the journey comes back to the same stop, though keys are pressed at the top while it loads', async ({ page }) => {
  await page.goto('/#aurora');
  await started(page);
  await arrived(page, 'aurora');
  // The journey does not scroll the page, so the reload restores it at the top, the address
  // still naming Aurora. A key that scrolls nothing there must not send the visitor to the hero.
  const release = await hold(page);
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
