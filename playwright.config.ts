import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/pixels',
  timeout: 120_000,
  fullyParallel: false,
  retries: 0,
  use: {
    headless: true,
  },
});
