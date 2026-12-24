import { expect, test, type Page } from '@playwright/test';
import { live } from './helpers';

// The name's ink show waits for its fonts and is drawn by code fetched on its own. When
// either cannot be had (a font blocker, a dropped connection, iOS Lockdown Mode) the name
// must still appear and the page must go on: it used to sit at "waiting to play" for good.

function uncaught(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  return errors;
}

async function nameShown(page: Page) {
  await expect(page.locator('html')).toHaveAttribute('data-ink', 'done', { timeout: 20_000 });
  // (The first of each: once the journey has mounted, the stage keeps copies of the hero.)
  await expect(page.locator('.hero__set').first()).toHaveCSS('opacity', '1');
  await expect(page.getByRole('heading', { level: 1 })).toBeInViewport();
  await expect(page.locator('.hero__intro').first()).toHaveCSS('opacity', '1');
}

for (const path of ['/', '/?tier=fallback']) {
  test(`${path}: the name is written and the page goes on when no web font can be fetched`, async ({ page }) => {
    const errors = uncaught(page);
    const refused: string[] = [];
    await page.route(/\.(woff2?|ttf|otf)(\?|$)/i, route => {
      refused.push(route.request().url());
      return route.abort('failed');
    });
    await page.goto(live(path));
    // The show starts by itself, well inside the 7 s after which the CSS safety net would
    // show the text anyway (it only shows the text: nothing else would have moved on).
    await expect(page.locator('html')).not.toHaveAttribute('data-ink', /^(full|quick)$/, { timeout: 5000 });
    await nameShown(page);
    expect(refused.length, 'The page asked for no web font: this test checks nothing').toBeGreaterThan(0);
    expect(errors).toEqual([]);
  });
}

test('the finished name is shown at once when the code that draws the show cannot be fetched', async ({ page }) => {
  const errors = uncaught(page);
  let refused = 0;
  await page.route(/\/ink\.worker[.-].*\.js(\?|$)/, route => {
    refused += 1;
    return route.abort('failed');
  });
  await page.goto(live('/'));
  await nameShown(page);
  expect(refused, 'The page asked for no ink worker: this test checks nothing').toBeGreaterThan(0);
  // The seal plays the show again. With nothing to draw it, the name must stay.
  await page.locator('[data-hero-seal]').first().dispatchEvent('pointerenter');
  await page.waitForTimeout(800);
  await nameShown(page);
  expect(errors).toEqual([]);
});
