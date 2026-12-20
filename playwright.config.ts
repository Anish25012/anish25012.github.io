import { defineConfig } from '@playwright/test';

const baseURL = 'http://localhost:4410';

export default defineConfig({
  fullyParallel: true,
  retries: 0,
  reporter: 'list',
  testDir: './tests/e2e',
  use: { baseURL, channel: 'chrome' },
  webServer: {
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
