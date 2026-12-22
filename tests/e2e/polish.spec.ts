import { expect, test } from '@playwright/test';
import { projects } from '../../src/data/projects';
import { arrived, journey } from './helpers';

// A stop is painted once before you fly to it (warmStop in stops.ts). At 2% opacity its
// dark text showed as a ghost over the hero's bright sky: it has to stay under one step
// of an 8-bit screen (1/255).
test('a stop warming up under the hero cannot be seen', async ({ page }) => {
  await journey(page);
  const opacity = await page.locator('#stealth').evaluate(el => {
    el.removeAttribute('data-shown');
    el.setAttribute('data-warm', '');
    return Number(getComputedStyle(el).opacity);
  });
  expect(opacity).toBeGreaterThan(0); // (at 0 the browser would skip painting it)
  expect(opacity).toBeLessThanOrEqual(1 / 255 + 1e-6);
});

// The ink show's wipe ends on a clip-path just past the last letter. Left in place it cut
// the name's wide glow off in a straight edge (clearest at night).
for (const mode of ['day', 'night']) {
  test(`the name's glow is not clipped once the ink show is over (${mode})`, async ({ page }) => {
    await page.addInitScript(m => localStorage.setItem('aj-portfolio-mode', m), mode);
    await journey(page);
    await expect(page.locator('html')).toHaveAttribute('data-ink', 'done', { timeout: 20_000 });
    const set = page.locator('.hero [data-ink-set]');
    await expect.poll(() => set.evaluateAll(els => els.map(el =>
      `${getComputedStyle(el).clipPath} ${el.getAnimations().length}`)), { timeout: 8000 })
      .toEqual((await set.count()) ? Array(await set.count()).fill('none 0') : []);
    expect(await set.count()).toBeGreaterThan(0);
  });
}

// Each book's first right-hand page: its name, summary and links are all there and fully
// shown once the book has opened (not left mid-way through their arrival).
for (const { id, name } of projects) {
  for (const mode of ['day', 'night']) {
    test(`${name}: the first page's text is fully shown (${mode})`, async ({ page }) => {
      await page.addInitScript(m => localStorage.setItem('aj-portfolio-mode', m), mode);
      await journey(page, `/#${id}`);
      await arrived(page, id);
      const book = page.locator(`#${id} [data-book]`);
      await expect(book).toHaveAttribute('data-open', '', { timeout: 15_000 });
      const copy = book.locator('[data-book-spread][data-active] .book__copy');
      await expect(copy.locator('.place__name')).toHaveText(name);
      // (The running head and the page number are faint by design: not checked.)
      const parts = copy.locator('.place__name, .book__heading, .book__text, a[href]');
      await expect.poll(() => parts.evaluateAll(els => els.filter(el => {
        const box = el.getBoundingClientRect();
        let shown = box.width > 0 && box.height > 0 && !el.getAnimations().some(a => a.playState === 'running' && !a.effect?.getComputedTiming().iterations?.toString().includes('Infinity'));
        for (let node: Element | null = el; node && shown; node = node.parentElement) {
          const style = getComputedStyle(node);
          shown = Number(style.opacity) > 0.99 && style.visibility === 'visible' && style.display !== 'none';
          if (node.matches('[data-book]')) break;
        }
        return !shown;
      }).map(el => `${el.tagName} ${el.textContent?.trim().slice(0, 30)}`)), { timeout: 10_000 }).toEqual([]);
      expect(await parts.count()).toBeGreaterThan(2);
    });
  }
}
