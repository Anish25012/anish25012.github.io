import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/?tier=fallback');
});

test('first visit shows both choices and follows the system theme', async ({ page }) => {
  const hero = page.locator('[data-hero]');
  await expect(hero).toHaveAttribute('data-mode', 'split');
  await expect(page.locator('html')).not.toHaveAttribute('data-theme');
  await expect(hero.getByRole('button', { name: /^dawn$/i })).toBeVisible();
  await expect(hero.getByRole('button', { name: /^night$/i })).toBeVisible();
});

test('choosing Night saves the theme and hides the choices on reload', async ({ page }) => {
  const hero = page.locator('[data-hero]');
  const html = page.locator('html');
  await hero.getByRole('button', { name: /^night$/i }).click();
  await expect(hero).toHaveAttribute('data-mode', 'night');
  await expect(html).toHaveAttribute('data-theme', 'night');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('aj-portfolio-mode'))).toBe('night');

  await page.reload();
  await expect(hero).toHaveAttribute('data-mode', 'night');
  await expect(html).toHaveAttribute('data-theme', 'night');
  await expect(hero.locator('[data-daynight="day"]')).toBeHidden();
  await expect(hero.locator('[data-daynight="night"]')).toBeHidden();
});

test('Enter on the focused pill switches modes and updates its accessible state', async ({ page }) => {
  const hero = page.locator('[data-hero]');
  const toggle = hero.locator('[data-daynight="toggle"]');
  await toggle.focus();
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(toggle).toHaveAttribute('aria-label', 'Switch to night');

  await page.keyboard.press('Enter');
  await expect(hero).toHaveAttribute('data-mode', 'night');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(toggle).toHaveAttribute('aria-label', 'Switch to day');

  await page.keyboard.press('Enter');
  await expect(hero).toHaveAttribute('data-mode', 'day');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(toggle).toHaveAttribute('aria-label', 'Switch to night');
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('entrance and reveal elements are opaque on load without scrolling', async ({ page }) => {
    // Take one snapshot so a delayed entrance cannot pass by retrying.
    const groups = await page.evaluate(() =>
      ['.hero__letter', '.hero__intro', '[data-reveal]'].map(selector => ({
        selector,
        opacities: Array.from(document.querySelectorAll(selector), el => getComputedStyle(el).opacity),
      })),
    );
    for (const { selector, opacities } of groups) {
      expect([...new Set(opacities)], selector).toEqual(['1']);
    }
  });

  test('choosing Night sets the final seam immediately', async ({ page }) => {
    // Read synchronously after the click, before even the first animation frame.
    const result = await page.locator('[data-hero]').evaluate(hero => {
      hero.querySelector<HTMLButtonElement>('[data-daynight="night"]')!.click();
      return {
        seam: Number(getComputedStyle(hero).getPropertyValue('--seam')),
        transitioning: hero.hasAttribute('data-transitioning'),
      };
    });
    expect(result).toEqual({ seam: -0.06, transitioning: false });
  });
});

test('with motion enabled the Night transition starts and then clears', async ({ page }) => {
  const hero = page.locator('[data-hero]');
  await hero.getByRole('button', { name: /^night$/i }).click();
  await expect(hero).toHaveAttribute('data-transitioning');
  await expect(hero).not.toHaveAttribute('data-transitioning', { timeout: 2500 });
});
