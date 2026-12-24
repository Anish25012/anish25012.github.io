import { expect, test, type Locator, type Page } from '@playwright/test';

export const stops = ['stealth', 'aurora', 'java-marking-system', 'skills', 'contact'];
export const cvs = ['Data analyst CV', 'Developer CV'];

export async function loaded(page: Page) {
  // The tier is chosen before the dynamic imports. Wait for the first frame or
  // a definite fallback, so a slow scene never turns into a skipped test.
  await page.locator('[data-hero]:is([data-ready], [data-tier="fallback"])').waitFor({ state: 'attached' });
  await page.evaluate(async () => { await document.fonts.ready; });
}

/**
 * The address of the live version as the site would choose it by itself (full, lighter or
 * the plain page), never the recordings: those are chosen automatically on a desktop with
 * built-in graphics, and have tests of their own (recorded.spec.ts).
 */
export function live(path: string) {
  if (/[?&](quality|tier)=/.test(path)) return path;
  const at = path.indexOf('#');
  const head = at < 0 ? path : path.slice(0, at);
  return `${head}${head.includes('?') ? '&' : '?'}quality=live${at < 0 ? '' : path.slice(at)}`;
}

export async function journey(page: Page, path = '/') {
  await page.goto(live(path));
  await started(page);
}

/** The journey has started on the page already open (or the test is skipped where it can't). */
export async function started(page: Page) {
  await loaded(page);
  if (await page.locator('html[data-stops]').count()) return;
  // Skip only where the device really can't run the journey (no WebGL2, or a software
  // renderer: the same rule as src/hero/quality.ts). Anywhere else, a missing journey
  // means it failed to start, and that is a failure, not a skip.
  const capable = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return false;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    return !/swiftshader|llvmpipe|softpipe|software|microsoft basic render/i.test(renderer);
  });
  expect(capable, 'The journey did not start on a browser that can run it').toBe(false);
  test.skip(true, 'This browser has no hardware WebGL2: the site shows the scrolling page.');
}

export async function arrived(page: Page, id: string) {
  // The hash changes at departure. Check the destination itself as well.
  await expect(page).toHaveURL(url => url.hash === (id === 'top' ? '' : `#${id}`));
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-at', id);
  await expect(html).toHaveAttribute('data-stage', id === 'top' ? 'hero' : 'world');
  const bar = page.locator('[data-stop-bar]');
  await expect(bar).toBeInViewport();
  const current = bar.locator('[aria-current="step"]');
  if (id === 'top') {
    await expect(current).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1 })).toBeInViewport();
  } else {
    await expect(current).toHaveAttribute('href', `#${id}`);
    await expect(page.locator('[data-stop][data-shown]')).toHaveAttribute('id', id);
    await expect(page.locator(`#${id}`)).toHaveCSS('opacity', '1');
  }
}

export async function noOverflow(page: Page) {
  // Mobile Chrome can expand innerWidth to fit overflowing content.
  const width = await page.locator('html').evaluate(el => el.scrollWidth - el.clientWidth);
  expect(width, 'Horizontal overflow in CSS pixels').toBeLessThanOrEqual(0);
}

export async function tapTargets(scope: Locator) {
  const small = await scope.locator('a[href]:visible, button:visible').evaluateAll(elements =>
    elements.map(el => {
      const { width, height } = el.getBoundingClientRect();
      return { name: el.getAttribute('aria-label') ?? el.textContent?.trim(), width, height };
    }).filter(({ width, height }) => width < 44 || height < 44),
  );
  expect(small, `Small targets in ${scope}`).toEqual([]);
}

// Playwright's touchscreen supports taps. Send a single real touch sequence
// through Chrome for swipes, including pointer capture on the book corners.
export async function swipe(page: Page, x: number, y: number, dx: number, dy: number) {
  const client = await page.context().newCDPSession(page);
  try {
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (const progress of [0.5, 1]) {
      await client.send('Input.dispatchTouchEvent', {
        type: 'touchMove', touchPoints: [{ x: x + dx * progress, y: y + dy * progress }],
      });
    }
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } finally {
    await client.detach();
  }
}
