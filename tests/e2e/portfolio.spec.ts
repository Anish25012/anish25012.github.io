import { expect, test } from '@playwright/test';
import { site } from '../../src/data/site';
import { arrived, cvs, journey, loaded, noOverflow, stops, tapTargets } from './helpers';

test('the skills rack and contact slips arrive with readable labels', async ({ page, isMobile }) => {
  await journey(page, '/#skills');
  await arrived(page, 'skills');
  const rack = page.locator('#skills [data-ema]');
  await expect(rack).toHaveCSS('--arrive', '1');
  await expect(rack).toBeInViewport();
  for (const group of site.skills) {
    const plaque = rack.getByRole('region', { name: group.name, exact: true });
    await expect(plaque).toBeVisible();
    await expect(plaque.getByRole('listitem')).toHaveText(group.skills);
  }
  await noOverflow(page);
  if (isMobile) await tapTargets(page.locator('#skills'));

  await page.keyboard.press('PageDown');
  await arrived(page, 'contact');
  const slips = page.locator('#contact [data-slips]');
  await expect(slips).toHaveCSS('--arrive', '1');
  await expect(slips).toBeInViewport();
  await expect(slips.getByRole('link', { name: /^Email/ })).toHaveAttribute('href', /^mailto:\S+@\S+$/);
  await expect(slips.getByRole('link', { name: 'LinkedIn' })).toHaveAttribute('href', /^https:\/\/(www\.)?linkedin\.com\/in\/.+/);
  await expect(slips.getByRole('link', { name: 'GitHub' })).toHaveAttribute('href', /^https:\/\/github\.com\/.+/);
  await expect(slips.locator('a[download]')).toHaveText(cvs);
  for (const link of await slips.getByRole('link').all()) await expect(link).toBeVisible();
  if (isMobile) await tapTargets(page.locator('#contact'));
  await noOverflow(page);
});

test('both CV links download distinct PDF documents', async ({ page, request }) => {
  await page.goto('/?tier=fallback#contact');
  await loaded(page);
  const urls = new Set<string>();
  for (const name of cvs) {
    const link = page.locator('#contact').getByRole('link', { name: new RegExp(name) });
    await expect(link).toHaveAttribute('download', '');
    const url = (await link.getAttribute('href'))!;
    urls.add(url);
    const response = await request.get(url);
    expect(response.ok()).toBe(true);
    expect(response.headers()['content-type']).toMatch(/^application\/pdf\b/i);
    expect((await response.body()).subarray(0, 5).toString()).toBe('%PDF-');
  }
  expect(urls.size).toBe(2);
});

const phone = /(?:\+44(?:[\s().-]*\d){9,11}|\b0[\s().-]*7(?:[\s().-]*\d){9})\b/;
// (Anish keeps "First Class Honours": a degree class is not a project grade.)
const classification = /\b(?:2\s*:\s*1|distinction)\b/i;
const grade = /\bgrade\s*(?:of|is|[:=-])?\s*\d+(?:\.\d+)?\s*%|\d+(?:\.\d+)?\s*%\s*grade\b/i;
const year = /\b20(?:1[5-9]|2\d|3[0-5])\b/g;

for (const layout of ['fallback', 'journey']) {
  test(`${layout} text keeps personal details and grades out of the portfolio`, async ({ page }) => {
    // Use the still demo frames so the results and sample labels are readable together.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    if (layout === 'fallback') {
      await page.goto('/?tier=fallback');
      await loaded(page);
    } else {
      await journey(page);
    }

    // Not in the markup either: no tel: links, and no number hidden from view.
    const html = await page.content();
    expect(html).not.toMatch(/href=["']?tel:/i);
    expect(html).not.toMatch(phone);

    const dates: string[] = [];
    async function checkText() {
      const text = await page.locator('body').innerText();
      expect(text).not.toMatch(phone);
      expect(text).not.toMatch(classification);
      const paintings = page.locator('#java-marking-system [data-book-spread]:visible .book__painting');
      let copy = text;
      for (const panel of await paintings.all()) {
        const picture = await panel.innerText();
        if (grade.test(picture) || /\bmarks?\s*(?:is|of|:)?\s*\d+|\b\d+\s*\/\s*100\b/i.test(picture)) {
          expect(picture).toMatch(/\bsample\b/i);
          copy = copy.replace(picture, '');
        }
      }
      expect(copy).not.toMatch(grade);
      // Fail normally for new years anywhere outside the three known locations.
      const known = /(?:PORTFOLIO\s*·|©|\d+ (?:March|April))\s+\d{4}\b/gi;
      expect(text.replace(known, '')).not.toMatch(year);
      dates.push(...text.match(known) ?? []);
    }

    await checkText();
    if (layout === 'journey') {
      for (const id of stops) {
        await page.keyboard.press('PageDown');
        await arrived(page, id);
        await checkText();
        const spreads = page.locator(`#${id} [data-book-spread]`);
        const count = await spreads.count();
        for (let index = 1; index < count; index++) {
          await page.keyboard.press('ArrowRight');
          await expect(spreads.nth(index)).toHaveAttribute('data-active');
          await expect(spreads.nth(index)).not.toHaveAttribute('data-arriving');
          await checkText();
        }
      }
    }
    // Years may appear only in the three known places (the hero label, the made-up
    // dates in Stealth's demo letter and the copyright line); none is a graduation year.
    expect(dates.length).toBeGreaterThan(0);
  });
}
