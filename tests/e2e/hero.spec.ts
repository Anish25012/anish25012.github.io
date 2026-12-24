import { expect, test } from '@playwright/test';
import { arrived, journey, live, loaded, noOverflow, tapTargets } from './helpers';

for (const [choice, mode] of [['Dawn', 'day'], ['Night', 'night']]) {
  test(`${choice} persists across reloads and the sun/moon switch reverses it`, async ({ page }) => {
    await page.goto(live('/'));
    await loaded(page);
    const hero = page.locator('[data-hero]');
    const html = page.locator('html');
    await expect(hero).toHaveAttribute('data-mode', 'split');
    await expect(hero.getByRole('heading', { name: 'Anish Joshi', level: 1 })).toBeInViewport();
    await expect(hero.getByText('Part analyst, part developer')).toBeInViewport();
    // Before anyone has chosen, the one sun/moon switch offers both: its sun half is
    // dawn, its moon half night (the big Dawn and Night buttons are gone).
    await expect(page.getByRole('button', { name: /^(Dawn|Night)$/ })).toHaveCount(0);
    const halves = page.locator('[data-daynight="toggle"] [data-daynight-side]');
    await expect(halves).toHaveCount(2);
    await page.locator(`[data-daynight="toggle"] [data-daynight-side="${mode}"]`).click();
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

test('before a choice, the keyboard takes the switch to night, then back to day', async ({ page }) => {
  await page.goto(live('/'));
  await loaded(page);
  const html = page.locator('html');
  const pill = page.locator('[data-daynight="toggle"]');
  await expect(page.locator('[data-hero]')).toHaveAttribute('data-mode', 'split');
  await expect(pill).toHaveAccessibleName('Switch to night');
  await pill.focus();
  await page.keyboard.press('Enter');
  await expect(html).toHaveAttribute('data-theme', 'night');
  await expect(pill).toHaveAccessibleName('Switch to day');
  await expect(pill).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Space');
  await expect(html).toHaveAttribute('data-theme', 'day');
  expect(await page.evaluate(() => localStorage.getItem('aj-portfolio-mode'))).toBe('day');
});
