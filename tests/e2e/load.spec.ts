import { expect, test } from '@playwright/test';
import { live, loaded } from './helpers';

for (const path of ['/', '/?tier=fallback']) {
  test(`${path} loads without console errors or uncaught exceptions`, async ({ page }) => {
    const errors: string[] = [];
    const sceneScripts: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      if (message.type() !== 'error') return;
      const url = message.location().url;
      if (/\/favicon\.(ico|svg)(\?|$)/.test(url) && /\b404\b/.test(message.text())) return;
      errors.push(`${url} ${message.text()}`);
    });
    page.on('request', request => {
      if (/\/(scene|world)[.-].*\.js$/.test(new URL(request.url()).pathname)) sceneScripts.push(request.url());
    });

    await page.goto(live(path));
    await loaded(page);
    if (path === '/?tier=fallback') {
      await expect(page.locator('[data-hero]')).toHaveAttribute('data-tier', 'fallback');
      await expect(page.locator('[data-hero-fallback]')).toBeVisible();
      const widths = await page.locator('[data-hero-fallback] img').evaluateAll(images =>
        images.map(image => (image as HTMLImageElement).naturalWidth));
      expect(widths.filter(width => width > 0)).toHaveLength(2);
      expect(sceneScripts).toEqual([]);
    }
    expect(errors).toEqual([]);
  });
}
