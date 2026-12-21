import { defineConfig } from '@playwright/test';

// E2E_URL tests a server that is already running (say, astro preview on another port);
// otherwise the suite builds the site and serves it itself.
const existing = process.env.E2E_URL;
const baseURL = existing ?? 'http://localhost:4410';

export default defineConfig({
  fullyParallel: true,
  // Leave GPU headroom for the animated WebGL scenes in each Chrome instance.
  workers: 3,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  retries: 0,
  reporter: 'list',
  testDir: './tests/e2e',
  use: { baseURL, channel: 'chrome' },
  webServer: existing ? undefined : {
    command: 'npm run build && npm run preview -- --port 4410',
    url: baseURL,
    reuseExistingServer: false,
    timeout: 180_000,
  },
  projects: [
    {
      name: 'desktop',
      use: { viewport: { width: 1440, height: 900 } },
    },
    {
      name: 'phone',
      use: {
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 2,
      },
    },
  ],
});
