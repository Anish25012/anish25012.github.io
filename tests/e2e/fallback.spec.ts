import { expect, test } from '@playwright/test';
import { projects } from '../../src/data/projects';
import { cvs, loaded, noOverflow } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/?tier=fallback');
  await loaded(page);
  await expect(page.locator('html')).not.toHaveAttribute('data-stops');
});

test('every project is readable in sequence without journey controls', async ({ page }) => {
  await expect(page.locator('[data-stop-bar]')).toBeHidden();
  await expect(page.locator('[data-book-next]:visible, [data-book-prev]:visible')).toHaveCount(0);
  await expect(page.locator('[data-book]')).toHaveCount(projects.length);
  let bottom = 0;
  for (const project of projects) {
    const book = page.locator(`#${project.id} [data-book]`);
    const spreads = book.locator('[data-book-spread]');
    await expect(spreads).toHaveCount(project.steps.length + 2);
    await expect(spreads.first()).toContainText(project.summary);
    await expect(spreads.last().getByRole('heading', { name: 'See it run' })).toBeVisible();
    for (const [index, spread] of (await spreads.all()).entries()) {
      await expect(spread).toBeVisible();
      await expect(spread).not.toHaveAttribute('inert');
      const rect = (await spread.boundingBox())!;
      expect(rect.y).toBeGreaterThanOrEqual(bottom);
      bottom = rect.y + rect.height;
      const step = project.steps[index - 1];
      if (step) {
        await expect(spread.getByRole('heading', { name: step.title, exact: true })).toBeVisible();
        await expect(spread.getByText(step.body, { exact: true })).toBeVisible();
      }
    }
  }
  await expect(page.locator('[data-ema]')).toBeVisible();
  await expect(page.locator('[data-slips]')).toBeVisible();
  await page.keyboard.press('End');
  await expect(page.locator('#contact')).toBeInViewport();
});

test('the scrolling page fits the viewport', async ({ page }) => {
  // Load /?tier=fallback. The document is 1537px wide at 1440px and 469px at 390px.
  await noOverflow(page);
});

test('each demo has space to display its sample', async ({ page, isMobile }) => {
  const demos = page.locator('[data-book-spread][data-demo] project-demo');
  await expect(demos).toHaveCount(projects.length);
  const collapsed = await demos.evaluateAll(elements => elements
    .filter(el => el.getBoundingClientRect().height === 0)
    .map(el => el.getAttribute('data-demo')));
  // At 390px on /?tier=fallback the last spread's heading remains, but each demo is 0px tall.
  expect(collapsed).toEqual([]);
});

test('Tab from the top reaches both CV downloads in reading order', async ({ page }) => {
  const links = page.locator('#contact a[download]');
  await expect(links).toHaveText(cvs);
  const limit = await page.locator('a[href], button, [tabindex]').count();
  let reached = 0;
  for (let tab = 0; tab < limit && reached < cvs.length; tab++) {
    await page.keyboard.press('Tab');
    if (await links.nth(reached).evaluate(link => link === document.activeElement)) {
      await expect(links.nth(reached)).toBeInViewport();
      reached++;
    }
  }
  expect(reached).toBe(cvs.length);
});
