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

// Tab moves on, and what it lands on comes into sight (a link in a later stop brings its
// stop in; on the plain page the browser scrolls to it): what never did was the hidden header.
async function tabThrough(page: Page, presses: number) {
  const landed: string[] = [];
  for (let i = 0; i < presses; i++) {
    await page.keyboard.press('Tab');
    landed.push(await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      return el?.closest('.site-header') ? 'header' : el?.tagName.toLowerCase() ?? 'nothing';
    }));
    await expect.poll(() => focusOutOfSight(page), { message: `Tab ${i + 1}`, timeout: 10_000 }).toBeNull();
  }
  return landed;
}

/** Can the header's first link take the focus at all? */
function headerTakesFocus(page: Page) {
  return page.evaluate(() => {
    const link = document.querySelector<HTMLElement>('.site-header__name')!;
    const before = document.activeElement as HTMLElement | null;
    link.focus();
    const took = document.activeElement === link;
    if (took) { link.blur(); before?.focus?.(); }
    return took;
  });
}

test('on the opening screen no Tab press lands on the hidden header, and each lands on something that can be seen', async ({ page }) => {
  await journey(page);
  await arrived(page, 'top');
  await expect(page.locator('.site-header')).toHaveAttribute('data-hidden', '');
  await expect(page.locator('.site-header')).toHaveCSS('visibility', 'hidden');
  expect(await headerTakesFocus(page)).toBe(false);
  // As many presses as the opening screen has things to land on (the hint, and the big
  // Dawn and Night buttons while it had them): the next would rightly go on to Stealth.
  const presses = await page.locator('[data-hero]').evaluate(hero => [...hero.querySelectorAll<HTMLElement>('a[href], button')]
    // (Not by opacity: the hint takes the focus while it is still fading in after the name.)
    .filter(el => el.tabIndex >= 0 && !(el as HTMLButtonElement).disabled && el.checkVisibility({ visibilityProperty: true })).length);
  expect(presses).toBeGreaterThan(0);
  const landed = await tabThrough(page, presses);
  expect(landed).not.toContain('header');
  expect(landed).not.toContain('body');
  // (And on this screen: a Tab into a later stop would have flown there.)
  await expect(page.locator('html')).toHaveAttribute('data-stop', 'top');
});

test('the header\'s links take the focus once it has slid in', async ({ page }) => {
  await journey(page, '/#skills');
  await arrived(page, 'skills');
  const header = page.locator('.site-header');
  await expect(header).not.toHaveAttribute('data-hidden');
  await expect(header).toHaveCSS('visibility', 'visible');
  await expect(header).toHaveCSS('opacity', '1');
  await header.locator('.site-header__name').focus();
  await expect(header.locator('.site-header__name')).toBeFocused();
  expect(await focusOutOfSight(page)).toBeNull();
  // And it leaves the Tab order again back at the opening screen: not at once (it slides
  // away first, as it always did), but once it has gone.
  await page.evaluate(() => {
    const el = document.querySelector<HTMLElement>('.site-header')!;
    new MutationObserver(() => {
      if (el.hasAttribute('data-hidden')) (window as unknown as { asked: string }).asked ??= getComputedStyle(el).visibility;
    }).observe(el, { attributes: true, attributeFilter: ['data-hidden'] });
  });
  await page.keyboard.press('Home');
  await arrived(page, 'top');
  expect(await page.evaluate(() => (window as unknown as { asked?: string }).asked), 'As it is asked to slide away').toBe('visible');
  await expect(header).toHaveCSS('visibility', 'hidden');
  expect(await headerTakesFocus(page)).toBe(false);
});

test('the plain page: the header is out of the Tab order while it is away, and back in it once it has slid in', async ({ page }) => {
  await page.goto('/?tier=fallback');
  await loaded(page);
  const header = page.locator('.site-header');
  await expect(header).toHaveAttribute('data-hidden', '');
  expect(await headerTakesFocus(page)).toBe(false);
  const landed = await tabThrough(page, 3);
  expect(landed).not.toContain('header');
  await page.locator('#contact').scrollIntoViewIfNeeded();
  await expect(header).not.toHaveAttribute('data-hidden');
  await expect(header).toHaveCSS('visibility', 'visible');
  await header.locator('.site-header__name').focus();
  await expect(header.locator('.site-header__name')).toBeFocused();
});
