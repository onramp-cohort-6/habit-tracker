import { defineConfig, devices } from '@playwright/test';

const isCi = !!process.env.CI;

/**
 * Browser tests against a running stack: `npm run dev` first, then
 * `npm run test:browser` (add `-- --headed` to watch). SLOW_MO=600 pauses that
 * many milliseconds between actions. PLAYWRIGHT_CHANNEL=chrome uses the
 * installed Chrome instead of downloading Playwright's Chromium.
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 120_000,
  // Next.js compiles each route on its first visit in development
  expect: { timeout: 30_000 },
  forbidOnly: isCi,
  retries: isCi ? 1 : 0,
  workers: 1,
  reporter: isCi ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: process.env.APP_URL ?? 'http://localhost:3000',
    channel: process.env.PLAYWRIGHT_CHANNEL,
    viewport: { width: 1280, height: 720 },
    video:
      process.env.RECORD_VIDEO === '1'
        ? { mode: 'on', size: { width: 1280, height: 720 } }
        : 'off',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: { slowMo: Number(process.env.SLOW_MO ?? 0) },
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
