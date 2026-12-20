import { expect, test } from '@playwright/test';

test('fallback loads the stills without requesting the Three.js scene', async ({ page }) => {
  const scenes: string[] = [];
  page.on('request', request => {
    if (request.url().includes('scene')) scenes.push(request.url());
  });
  await page.goto('/?tier=fallback');
  await expect(page.locator('[data-hero]')).toHaveAttribute('data-tier', 'fallback');
  await expect(page.locator('[data-hero-fallback]')).toBeVisible();
  expect(scenes).toEqual([]);
});

test('loading the page produces no console errors or uncaught exceptions', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() !== 'error') return;
    const url = message.location().url;
    if (/\/favicon\.ico(?:\?|$)/.test(url) && message.text().includes('Failed to load resource')) return;
    errors.push(`${url} ${message.text()}`);
  });
  await page.goto('/?tier=fallback');
  await page.evaluate(async () => { await document.fonts.ready; });
  expect(errors).toEqual([]);
});
