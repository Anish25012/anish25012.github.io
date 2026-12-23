import { expect, test, type Locator, type Page } from '@playwright/test';
import { projects } from '../../src/data/projects';
import { arrived, journey, noOverflow, swipe, tapTargets } from './helpers';

async function dragCorner(page: Page, book: Locator, fraction: number, touch: boolean) {
  const corner = book.locator('[data-book-corner="next"]');
  await expect(corner).toBeInViewport();
  const rect = (await corner.boundingBox())!;
  const x = rect.x + rect.width / 2;
  const y = rect.y + rect.height / 2;
  const distance = (await book.locator('.book__pages').boundingBox())!.width * fraction;
  if (touch) {
    await swipe(page, x, y, -distance, 0);
  } else {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - distance, y, { steps: 5 });
    await page.mouse.up();
  }
}

/**
 * The pages made ready either side of the one being read, in one look: how many there are,
 * and how many of them can be seen, reached or heard by a screen reader (none may be).
 * Playwright counts a see-through element as visible, so ':visible' cannot tell.
 */
function nearbyPages(book: Locator) {
  return book.locator('[data-book-spread][data-nearby]').evaluateAll(spreads => ({
    ready: spreads.length,
    exposed: spreads.filter((spread) => {
      const whole = Number(getComputedStyle(spread).opacity);
      const seen = [...spread.children].some(part => whole * Number(getComputedStyle(part).opacity) > 0.01);
      const reached = [...spread.querySelectorAll('a[href], button, input, select, textarea, summary, iframe, [tabindex], [contenteditable]')]
        .some(el => !el.closest('[inert]'));
      const announced = !spread.closest('[inert], [aria-hidden="true"]');
      return seen || reached || announced;
    }).length,
  }));
}

async function expectPlayback(demo: Locator) {
  // Each loop updates either timed cues or the player's seek bar. A static
  // first frame with the right data attributes must not pass.
  const frame = () => demo.locator('[data-from], [data-fill]').evaluateAll(elements =>
    elements.map(el => el.getAttribute('style')));
  const initial = await frame();
  expect(initial.length).toBeGreaterThan(0);
  await expect.poll(frame, { timeout: 16_000 }).not.toEqual(initial);
}

for (const { id, name, steps } of projects) {
  test(`${name} opens, turns both ways and plays its demo`, async ({ page, isMobile }) => {
    await journey(page, `/#${id}`);
    await arrived(page, id);
    const stop = page.locator(`#${id}`);
    const book = stop.locator('[data-book]');
    const spreads = book.locator('[data-book-spread]');
    const previous = book.getByRole('button', { name: 'Previous page' });
    const next = book.getByRole('button', { name: 'Next page' });
    const total = steps.length + 2;

    async function onPage(number: number) {
      await expect(book.locator('[data-book-count]')).toHaveText(`Page ${number} of ${total}`);
      await expect(spreads.nth(number - 1)).toHaveAttribute('data-active');
      await expect(book.locator('[data-book-spread][data-active]')).toHaveCount(1);
      await expect(book.locator('[data-departing], [data-arriving]')).toHaveCount(0);
      await expect(spreads.nth(number - 1)).toBeInViewport();
      expect((await nearbyPages(book)).exposed, 'Nearby pages that can be seen or reached').toBe(0);
      if (isMobile) {
        // (Its neighbours are laid out but hidden, to be fitted to the page: not counted.)
        await expect(book.locator('[data-book-spread]:not([data-nearby]):visible')).toHaveCount(1);
        await noOverflow(page);
      }
    }

    await expect(book).toHaveAttribute('data-open');
    await expect(spreads).toHaveCount(total);
    await onPage(1);
    // The page ahead is made ready in a free moment: laid out, but neither seen nor within reach.
    // (Judged on the very look that found one: a page's content changing clears them for a moment.)
    let nearby = { ready: 0, exposed: 0 };
    await expect.poll(async () => (nearby = await nearbyPages(book)).ready, { message: 'No page was made ready nearby' })
      .toBeGreaterThan(0);
    expect(nearby.exposed, 'Nearby pages that can be seen or reached').toBe(0);
    await expect(previous).toBeDisabled();
    await expect(next).toBeEnabled();
    await expect(spreads.first().locator('.place__name')).toHaveText(name);
    if (isMobile) {
      await tapTargets(stop);
      const bar = (await page.locator('[data-stop-bar]').boundingBox())!;
      const bounds = (await book.boundingBox())!;
      expect(bounds.y + bounds.height).toBeLessThanOrEqual(bar.y);
    }

    await next.click();
    await onPage(2);
    await previous.click();
    await onPage(1);
    await next.focus();
    await page.keyboard.press('ArrowRight');
    await onPage(2);
    await page.keyboard.press('ArrowLeft');
    await onPage(1);
    await book.locator('[data-book-corner="next"]').click();
    await onPage(2);
    await book.locator('[data-book-corner="prev"]').click();
    await onPage(1);
    await dragCorner(page, book, 0.3, isMobile);
    await onPage(1);
    await dragCorner(page, book, 0.7, isMobile);
    await onPage(2);

    for (const [index, step] of steps.entries()) {
      const spread = spreads.nth(index + 1);
      const heading = spread.locator('h2, h3');
      await expect(heading).toBeVisible();
      await expect(heading).toHaveText(step.title);
      if (isMobile && index === 0) {
        const { x, y, width, height } = (await spread.boundingBox())!;
        await swipe(page, x + width * 0.8, y + height * 0.3, -width * 0.6, 0);
      } else {
        await next.click();
      }
      await onPage(index + 3);
    }
    await expect(next).toBeDisabled();
    await expect(previous).toBeEnabled();
    await expect(spreads.last()).toHaveAttribute('data-demo');
    const demo = spreads.last().locator(`project-demo[data-demo="${id}"]`);
    await expect(demo).toBeInViewport();
    await expectPlayback(demo);
  });
}
