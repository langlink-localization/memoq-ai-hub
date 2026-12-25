import { defineConfig } from '@playwright/test';

const baseURL = 'http://127.0.0.1:4179';

export default defineConfig({
  testDir: './e2e',
  outputDir: './test-output/browser',
  forbidOnly: true,
  workers: 1,
  retries: 0,
  timeout: 45_000,
  reporter: 'line',
  updateSnapshots: 'none',
  expect: {
    timeout: 10_000,
    toHaveScreenshot: { threshold: 0.05, maxDiffPixels: 0 }
  },
  use: {
    baseURL,
    browserName: 'chromium',
    viewport: { width: 1440, height: 900 },
    locale: 'en-US',
    timezoneId: 'Asia/Shanghai',
    serviceWorkers: 'block',
    reducedMotion: 'reduce'
  },
  webServer: {
    command: 'vite preview --config vite.renderer.config.mjs --host 127.0.0.1 --port 4179 --strictPort',
    url: baseURL,
    reuseExistingServer: false
  }
});
