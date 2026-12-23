import { expect, test, type Page } from '@playwright/test';
import { arrived, journey, loaded } from './helpers';

// What has the keyboard's focus, and can it be seen? (The site header slides away on the
// opening screen; its links used to stay in the Tab order there, four presses in a row
// with no focus to be seen.)
function focusOutOfSight(page: Page) {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return null;
    const box = el.getBoundingClientRect();
    const hidden = box.width === 0 || box.height === 0
      || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })
      || box.bottom <= 0 || box.top >= innerHeight || box.right <= 0 || box.left >= innerWidth;
    return hidden ? `${el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 40)}"` : null;
  });
}

async function tabThrough(page: Page, presses: number) {
  const lost: string[] = [];
  for (let i = 0; i < presses; i++) {
    await page.keyboard.press('Tab');
    const what = await focusOutOfSight(page);
    if (what) lost.push(`Tab ${i + 1}: ${what}`);
  }
  return lost;
}

test('on the opening screen every Tab press lands on something that can be seen', async ({ page }) => {
  await journey(page);
  await arrived(page, 'top');
  await expect(page.locator('.site-header')).toHaveAttribute('data-hidden', '');
  expect(await tabThrough(page, 5)).toEqual([]);
  // Something did take the focus: the test is not passing on an empty page.
  expect(await page.evaluate(() => document.activeElement !== document.body)).toBe(true);
});

test('the header\'s links can be reached with Tab once it has slid in', async ({ page }) => {
  await journey(page, '/#skills');
  await arrived(page, 'skills');
  const header = page.locator('.site-header');
  await expect(header).not.toHaveAttribute('data-hidden');
  await expect(header).toHaveCSS('visibility', 'visible');
  await expect(header).toHaveCSS('opacity', '1');
  await page.keyboard.press('Tab');
  await expect(header.locator('.site-header__name')).toBeFocused();
  expect(await focusOutOfSight(page)).toBeNull();
});

test('the plain page: no Tab press lands on the header while it is away, and it can be reached once it is back', async ({ page }) => {
  await page.goto('/?tier=fallback');
  await loaded(page);
  const header = page.locator('.site-header');
  await expect(header).toHaveAttribute('data-hidden', '');
  expect(await tabThrough(page, 4)).toEqual([]);
  await page.locator('#contact').scrollIntoViewIfNeeded();
  await expect(header).not.toHaveAttribute('data-hidden');
  await expect(header).toHaveCSS('visibility', 'visible');
  await header.locator('.site-header__name').focus();
  await expect(header.locator('.site-header__name')).toBeFocused();
});
