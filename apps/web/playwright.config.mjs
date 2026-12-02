import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './test/e2e',
  timeout: 90_000,
  workers: 1,
  use: { browserName: 'chromium', viewport: { width: 390, height: 844 }, actionTimeout: 10_000, trace: 'retain-on-failure' },
});
