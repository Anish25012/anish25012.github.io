import { expect, test } from '@playwright/test';
import { loaded } from './helpers';

test('plain page control names contain their visible labels', async ({ page }) => {
  await page.goto('/?quality=static');
  await loaded(page);
  const controls = page.locator(':is(a, button, [role="button"], [role="link"])[aria-label]:visible');
  await expect(controls.first()).toBeVisible();
  const mismatches = await controls.evaluateAll(nodes => {
    const normalise = (text: string) => text.trim().replace(/\s+/g, ' ').toLowerCase();
    return nodes.filter(node => {
      const label = normalise(node.getAttribute('aria-label') ?? '');
      const text = normalise(node.textContent ?? '');
      return text && !label.includes(text);
    }).map(node => node.className);
  });
  expect(mismatches).toEqual([]);
});
