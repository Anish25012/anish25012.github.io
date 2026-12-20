import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/?tier=fallback');
  await page.evaluate(async () => { await document.fonts.ready; });
});

test('the header appears at Projects and the sun/moon pill changes the theme', async ({ page }) => {
  const header = page.locator('[data-site-header]');
  await expect(header).toHaveAttribute('data-hidden');
  await page.locator('#projects').evaluate(el => el.scrollIntoView({ behavior: 'instant' }));
  await expect(header).not.toHaveAttribute('data-hidden');
  await expect(header).toBeInViewport();

  const toggle = page.locator('.site-switch');
  await toggle.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'night');
  await expect(page.locator('[data-hero]')).toHaveAttribute('data-mode', 'night');
  await toggle.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'day');
});

async function expectNoOverflow(page: Page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth))
    .toBeLessThanOrEqual(0);
}

test('the name fits and the page has no horizontal overflow at either end', async ({ page }) => {
  await expectNoOverflow(page);
  await expect(page.locator('[data-hero-name]')).toBeInViewport({ ratio: 1 });
  await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
  await expect(page.locator('#contact')).toBeInViewport();
  await expectNoOverflow(page);
});

test.describe('phone tap targets', () => {
  test.skip(({ isMobile }) => !isMobile, 'Phone layout only');
  const homeLink = '[data-site-header] a[href="#top"]';

  test.beforeEach(async ({ page }) => {
    await page.locator('#contact').evaluate(el => el.scrollIntoView({ behavior: 'instant' }));
    await expect(page.locator('[data-site-header]')).not.toHaveAttribute('data-hidden');
  });

  test('the header home link is at least 44px tall', async ({ page }) => {
    const link = page.locator(homeLink);
    await expect(link).toBeInViewport();
    const height = await link.evaluate(el => el.getBoundingClientRect().height);
    expect(height).toBeGreaterThanOrEqual(44);
  });

  test('all other visible links and buttons are at least 44px tall', async ({ page }) => {
    const targets = page.locator(`:is(main, footer, header) :is(a, button):visible:not(${homeLink})`);
    await expect(targets.first()).toBeVisible();
    const small = await targets.evaluateAll(elements => elements
      .filter(el => !(el.matches('p a') && getComputedStyle(el).display === 'inline'))
      .map(el => ({
        name: el.getAttribute('aria-label') ?? el.textContent?.trim(),
        height: el.getBoundingClientRect().height,
      }))
      .filter(target => target.height < 44));
    expect(small).toEqual([]);
  });
});

test('the contact section offers both CVs as real PDFs, plus email and LinkedIn', async ({ page, request }) => {
  const contact = page.locator('#contact');
  for (const name of ['Data analyst CV', 'Developer CV']) {
    const link = contact.getByRole('link', { name });
    await expect(link).toHaveAttribute('download', '');
    const res = await request.get((await link.getAttribute('href'))!);
    expect(res.ok()).toBe(true);
    expect((await res.body()).subarray(0, 5).toString()).toBe('%PDF-');
  }
  await expect(contact.getByRole('link', { name: 'Email' })).toHaveAttribute('href', /^mailto:/);
  await expect(contact.getByRole('link', { name: 'LinkedIn' })).toHaveAttribute('href', /linkedin\.com\/in\//);
});

test('no phone number appears anywhere on the page', async ({ page }) => {
  const html = await page.content();
  // UK numbers, with or without spaces or a +44 prefix.
  expect(html).not.toMatch(/(\+44\s?|\b0)7\d{3}\s?\d{6}\b/);
  expect(html).not.toMatch(/tel:/);
});
