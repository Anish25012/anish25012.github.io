import { expect, test, type Page } from '@playwright/test';
import { arrived, started } from './helpers';

// Until the journey mounts, the page scrolls like any other, and on a slow machine or
// connection that lasts long enough to scroll down and start reading. Here the 3D scene's
// code is held back, the visitor scrolls, and only then is it let through.
async function openHeld(page: Page) {
  let release!: () => void;
  const held = new Promise<void>(done => { release = done; });
  await page.route(/\/scene[.-].*\.js$/, async route => {
    await held;
    await route.continue();
  });
  await page.goto('/');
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
