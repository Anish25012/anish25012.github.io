import { expect, test } from '@playwright/test';
import { arrived, journey, stops, swipe } from './helpers';

test('one wheel gesture or upward swipe moves exactly one stop', async ({ page, isMobile }) => {
  await journey(page);
  await arrived(page, 'top');
  if (isMobile) await swipe(page, 190, 600, 0, -230);
  else await page.mouse.wheel(0, 280);
  await arrived(page, 'stealth');
});

test('keyboard travel follows the path in both directions', async ({ page }) => {
  await journey(page);
  for (const [index, id] of stops.entries()) {
    await page.keyboard.press(index % 2 ? 'PageDown' : 'ArrowDown');
    await arrived(page, id);
  }
  await page.keyboard.press('PageUp');
  await arrived(page, 'skills');
  await page.keyboard.press('Home');
  await arrived(page, 'top');
  await page.keyboard.press('End');
  await arrived(page, 'contact');
});

test('a direct Aurora link honours a second key during a flight', async ({ page }) => {
  await journey(page, '/#aurora');
  await arrived(page, 'aurora');
  await expect(page.locator('#aurora [data-book]')).toHaveAttribute('data-open');
  await page.keyboard.press('PageDown');
  expect(new URL(page.url()).hash).toBe('#java-marking-system');
  await page.keyboard.press('ArrowDown');
  await arrived(page, 'skills');
});

test('a link with a fragment that cannot be decoded still starts the journey', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  // (It used to throw as the journey mounted: stuck on the opening screen for good.)
  await journey(page, '/#%');
  await expect(page.locator('html')).toHaveAttribute('data-stop', 'top');
  await page.keyboard.press('ArrowDown');
  await arrived(page, 'stealth');
  await page.evaluate(() => { location.hash = '#%E0%A4%A'; });
  await page.keyboard.press('ArrowDown');
  await arrived(page, 'aurora');
  expect(errors).toEqual([]);
});

test('each bar link jumps directly and the keyboard moves and activates focus', async ({ page }) => {
  await journey(page);
  const bar = page.locator('[data-stop-bar]');
  const links = bar.getByRole('link');
  await expect(links).toHaveText(['Stealth', 'Aurora', 'Java', 'Skills', 'Contact']);
  for (const id of ['skills', 'aurora', 'contact', 'java-marking-system', 'stealth']) {
    await bar.locator(`a[href="#${id}"]`).click();
    await arrived(page, id);
  }

  await links.first().focus();
  await page.keyboard.press('End');
  await expect(links.last()).toBeFocused();
  await page.keyboard.press('Home');
  await expect(links.first()).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(links.nth(1)).toBeFocused();
  await page.keyboard.press('Enter');
  await arrived(page, 'aurora');
  await links.last().focus();
  await page.keyboard.press('ArrowLeft');
  await expect(links.nth(3)).toBeFocused();
  await page.keyboard.press('Space');
  await arrived(page, 'skills');
});

test('reduced motion fades between stops with books already open', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await journey(page);
  for (const id of stops.slice(0, 3)) {
    await page.keyboard.press('Space');
    const stop = page.locator(`#${id}`);
    await expect(page.locator('html')).toHaveAttribute('data-fading');
    await expect(stop).toHaveAttribute('data-shown');
    // A retry here would also accept the normal delayed opening.
    expect(await stop.locator('[data-book]').getAttribute('data-open')).not.toBeNull();
    await arrived(page, id);
    await expect(page.locator('html')).not.toHaveAttribute('data-fading');
  }
});
