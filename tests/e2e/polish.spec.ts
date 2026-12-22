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

// A page whose text is taller than the page shows a scrollbar (the Java book's first page
// did at every desktop size). book.ts fits such pages: every page of every book has to
// fit, at the common laptop sizes and on phones.
const SIZES: Record<string, [number, number][]> = {
  desktop: [[1366, 768], [1440, 900], [1536, 864], [1920, 1080]],
  phone: [[390, 844], [412, 915], [360, 740]],
};
for (const { id, name } of projects) {
  test(`${name}: no page of the book needs a scrollbar`, async ({ page }, info) => {
    test.setTimeout(240_000);
    await page.emulateMedia({ reducedMotion: 'reduce' }); // (turns are instant: this is about layout)
    for (const [width, height] of SIZES[info.project.name] ?? []) {
      await page.setViewportSize({ width, height });
      await journey(page, `/#${id}`);
      await arrived(page, id);
      const book = page.locator(`#${id} [data-book]`);
      await expect(book).toHaveAttribute('data-open', '', { timeout: 15_000 });
      const pages = await book.locator('[data-book-spread]').count();
      expect(pages).toBeGreaterThan(1);
      // (The book reopens where it was left: back to its first page.)
      const back = book.locator('[data-book-prev]');
      while (await back.isEnabled()) await back.click();
      for (let n = 1; n <= pages; n++) {
        await expect(book.locator('[data-book-count]')).toHaveText(`Page ${n} of ${pages}`);
        const copy = book.locator('[data-book-spread][data-active] .book__copy');
        await expect.poll(() => copy.evaluate(el => el.scrollHeight - el.clientHeight),
          { message: `${width}x${height}, page ${n}: text taller than the page by (px)` }).toBeLessThanOrEqual(0);
        if (n < pages) await book.locator('[data-book-next]').click();
      }
    }
  });
}
