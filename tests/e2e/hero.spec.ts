import { expect, test } from '@playwright/test';
import { arrived, journey, loaded, noOverflow, tapTargets } from './helpers';

for (const [choice, mode] of [['Dawn', 'day'], ['Night', 'night']]) {
  test(`${choice} persists across reloads and the sun/moon switch reverses it`, async ({ page }) => {
    await page.goto('/');
    await loaded(page);
    const hero = page.locator('[data-hero]');
    const html = page.locator('html');
    await expect(hero).toHaveAttribute('data-mode', 'split');
    await expect(hero.getByRole('heading', { name: 'Anish Joshi', level: 1 })).toBeInViewport();
    await expect(hero.getByText('Part analyst, part developer')).toBeInViewport();
    await expect(hero.getByRole('button', { name: choice, exact: true })).toBeVisible();
    await hero.getByRole('button', { name: choice, exact: true }).press('Enter');
    await expect(html).toHaveAttribute('data-theme', mode);
    expect(await page.evaluate(() => localStorage.getItem('aj-portfolio-mode'))).toBe(mode);

    await page.reload();
    await loaded(page);
    await expect(hero).toHaveAttribute('data-mode', mode);
    await expect(html).toHaveAttribute('data-theme', mode);
    await expect(hero.getByRole('button', { name: /^(Dawn|Night)$/ })).toHaveCount(0);
    const opposite = mode === 'day' ? 'night' : 'day';
    const pill = page.getByRole('button', { name: `Switch to ${opposite}` });
    await expect(pill).toHaveAttribute('aria-pressed', String(mode === 'night'));
    await pill.click();
    await expect(html).toHaveAttribute('data-theme', opposite);
    await expect(hero).toHaveAttribute('data-mode', opposite);
    expect(await page.evaluate(() => localStorage.getItem('aj-portfolio-mode'))).toBe(opposite);
  });
}

test('the hero hint starts the journey at Stealth', async ({ page, isMobile }) => {
  await journey(page);
  await arrived(page, 'top');
  const hint = page.locator('[data-hero] [data-scroll-hint]');
  await expect(hint).toHaveAccessibleName(isMobile ? 'Swipe up to begin' : 'Scroll to begin');
  await expect(hint).toHaveCSS('opacity', '1');
  await expect(hint).toBeInViewport({ ratio: 1 });
  await noOverflow(page);
  if (isMobile) {
    await tapTargets(page.locator('[data-hero]'));
    await tapTargets(page.locator('[data-stop-bar]'));
    await hint.tap();
  } else {
    await hint.click();
  }
  await arrived(page, 'stealth');
  await expect(hint).toBeHidden();
});

test('the centre of each hero choice accepts a tap', async ({ page, isMobile }) => {
  await journey(page);
  const hero = page.locator('[data-hero]');
  await expect(hero.locator('[data-scroll-hint]')).toHaveCSS('opacity', '1');
  const choices = hero.getByRole('button', { name: /^(Dawn|Night)$/ });
  await expect(choices).toHaveCount(2);
  const blocked = await choices.evaluateAll(buttons => buttons.filter(button => {
    const rect = button.getBoundingClientRect();
    return !button.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
  }).map(button => button.textContent?.trim()));
  // At 390 × 844 the hint covers both button centres. Tapping Night starts Stealth.
  expect(blocked).toEqual([]);
});
