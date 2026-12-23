import { expect, test, type Locator, type Page } from '@playwright/test';
import { arrived, journey, loaded, tapTargets } from './helpers';

// The stop bar runs across the top on wider screens and along the bottom on phones
// (stopbar.css: 700px and under), with the one sun/moon switch at the top right. It must
// never sit on the name, the scroll hint, a book or a title, at any common size.
const box = async (l: Locator) => (await l.boundingBox())!;
const apart = (a: { x: number; y: number; width: number; height: number }, b: typeof a) =>
  a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;

async function settled(page: Page) {
  await expect(page.locator('[data-stop-bar]')).toHaveCSS('opacity', '1');
  await expect(page.locator('[data-hero] [data-scroll-hint]')).toHaveCSS('opacity', '1');
}

const SIZES: Record<string, [number, number, 'top' | 'bottom'][]> = {
  desktop: [[1366, 768, 'top'], [1920, 1080, 'top'], [1280, 720, 'top'], [1024, 600, 'top'], [768, 1024, 'top'], [844, 390, 'top'], [701, 800, 'top']],
  phone: [[390, 844, 'bottom'], [360, 740, 'bottom'], [412, 915, 'bottom'], [700, 800, 'bottom']],
};

test('the stop bar keeps clear of everything on the opening screen and at a stop', async ({ page }, info) => {
  test.setTimeout(240_000);
  for (const [width, height, where] of SIZES[info.project.name] ?? []) {
    const at = `${width}x${height}`;
    await page.setViewportSize({ width, height });
    await journey(page);
    await arrived(page, 'top');
    await settled(page);
    const bar = await box(page.locator('[data-stop-bar]'));
    const pill = await box(page.locator('[data-daynight="toggle"]'));
    if (where === 'top') expect(bar.y + bar.height, `${at}: bar in the top band`).toBeLessThan(80);
    else expect(bar.y, `${at}: bar at the bottom`).toBeGreaterThan(height - 80);
    expect(Math.abs(bar.x + bar.width / 2 - width / 2), `${at}: bar centred`).toBeLessThanOrEqual(1);
    expect(bar.x, at).toBeGreaterThanOrEqual(0);
    expect(bar.x + bar.width, at).toBeLessThanOrEqual(width);
    // The switch: top right, clearly apart from the names.
    expect(pill.y, at).toBeLessThan(80);
    expect(pill.x + pill.width, at).toBeGreaterThan(width - 80);
    if (where === 'top') expect(pill.x - (bar.x + bar.width), `${at}: room between the names and the switch`).toBeGreaterThanOrEqual(16);
    for (const [name, selector] of [['the name', '[data-hero] h1'], ['the tagline', '[data-hero] .hero__intro'], ['the scroll hint', '[data-hero] [data-scroll-hint]']]) {
      const other = page.locator(selector);
      // (A sideways phone is too short for the hint: it may be off screen, not covered.)
      if (!(await other.isVisible())) continue;
      expect(apart(bar, await box(other)), `${at}: the bar is clear of ${name}`).toBe(true);
      expect(apart(pill, await box(other)), `${at}: the switch is clear of ${name}`).toBe(true);
    }
    // Every name in the bar is a comfortable target, and none is squeezed.
    const names = page.locator('[data-stop-bar] a');
    for (const link of await names.all()) {
      const b = await box(link);
      expect(b.height, at).toBeGreaterThanOrEqual(44);
      expect(b.width, at).toBeGreaterThanOrEqual(44);
      const text = await link.evaluate((el) => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect().width; });
      expect(b.width - text, `${at}: room around "${await link.textContent()}"`).toBeGreaterThanOrEqual(12);
    }
    await tapTargets(page.locator('[data-stop-bar]'));
    expect(pill.width, at).toBeGreaterThanOrEqual(44);
    expect(pill.height, at).toBeGreaterThanOrEqual(44);

    // At a project stop: clear of the chapter title, the book and its page count.
    await page.locator('[data-stop-bar] a[href="#stealth"]').click();
    await arrived(page, 'stealth');
    const book = page.locator('#stealth [data-book]');
    await expect(book).toHaveAttribute('data-open', '', { timeout: 15_000 });
    const barAt = await box(page.locator('[data-stop-bar]'));
    for (const [name, selector] of [['the book', '#stealth .book__stage'], ['the chapter title', '#stealth .chapter__name'], ['the page count', '#stealth [data-book-count]']]) {
      await expect.poll(async () => apart(barAt, await box(page.locator(selector))), { message: `${at}: the bar is clear of ${name}` }).toBe(true);
    }
    const count = await box(page.locator('#stealth [data-book-count]'));
    expect(count.y + count.height, `${at}: the page count is on screen`).toBeLessThanOrEqual(height);
    // Skills and Contact (plaques, slips) on wider screens: clear of the bar across the top
    // and, as the page cannot scroll there, wholly on screen now that they may reach lower.
    // (Phones are as they were: the block reaches down behind the bar at the bottom and
    // scrolls. A phone turned sideways, under 500 px high, has never had the height.)
    if (where === 'top') {
      for (const id of ['skills', 'contact']) {
        await page.locator(`[data-stop-bar] a[href="#${id}"]`).click();
        await arrived(page, id);
        const block = page.locator(`#${id} [data-stop-anchor]`).first();
        await expect.poll(async () => apart(barAt, await box(block)), { message: `${at}: the bar is clear of ${id}` }).toBe(true);
        await expect.poll(async () => apart(barAt, await box(page.locator(`#${id} [data-chapter]`).first())), { message: `${at}: the bar is clear of the title of ${id}` }).toBe(true);
        if (height >= 500) {
          await expect.poll(async () => { const b = await box(block); return b.y >= 0 && b.y + b.height <= height; }, { message: `${at}: ${id} is wholly on screen` }).toBe(true);
        }
      }
    }
    await page.locator('[data-stop-bar] a[href="#stealth"]').click();
    await arrived(page, 'stealth');
    // The header shows the name once (the way home), and no second set of links.
    await expect(page.locator('.site-header__name')).toBeVisible();
    if (where === 'top') {
      await expect(page.locator('.site-header__nav')).toBeHidden();
      expect(apart(barAt, await box(page.locator('.site-header__name'))), `${at}: the bar is clear of the header's name`).toBe(true);
    }
  }
});

test('the bar marks the current stop for screen readers and shows a focus ring', async ({ page }) => {
  await journey(page);
  await settled(page);
  const bar = page.getByRole('navigation', { name: 'Sections' }).filter({ has: page.locator('[data-stop-bar-item]') });
  await expect(bar.getByRole('link')).toHaveText(['Stealth', 'Aurora', 'Java', 'Skills', 'Contact']);
  const aurora = bar.getByRole('link', { name: 'Aurora' });
  await aurora.focus();
  await expect(aurora).toHaveCSS('outline-style', 'solid');
  await page.keyboard.press('Enter');
  await arrived(page, 'aurora');
  await expect(aurora).toHaveAttribute('aria-current', 'step');
  // The progress stroke ends where the current name's column ends.
  const progress = await page.locator('[data-stop-bar]').evaluate((el) => {
    const li = el.querySelector('[aria-current]')!.parentElement!; const ol = li.parentElement!;
    return [Number(getComputedStyle(el).getPropertyValue('--progress')), (li.offsetLeft + li.offsetWidth) / ol.offsetWidth];
  });
  expect(progress[0]).toBeCloseTo(progress[1], 2);
});

test('the plain page keeps its own header and shows no stop bar', async ({ page }) => {
  await page.goto('/?quality=static');
  await loaded(page);
  await expect(page.locator('[data-stop-bar]')).toBeHidden();
  await expect(page.getByRole('button', { name: /^(Dawn|Night)$/ })).toHaveCount(0);
  await expect(page.locator('[data-daynight="toggle"]')).toHaveCount(1);
  await expect(page.locator('[data-daynight="toggle"]')).toBeVisible();
  await page.locator('#skills').scrollIntoViewIfNeeded();
  const header = page.locator('.site-header');
  await expect(header).not.toHaveAttribute('data-hidden', '');
  if ((page.viewportSize()?.width ?? 0) > 560) await expect(page.locator('.site-header__nav')).toBeVisible();
  await expect(page.locator('.site-header__name')).toHaveCount(1);
});
