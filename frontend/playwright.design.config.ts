import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/design',
  outputDir: process.env.MOOD_LOG_DESIGN_OUTPUT || 'test-results',
  use: { baseURL: 'http://127.0.0.1:3000', browserName: 'chromium' },
  timeout: 60_000,
});
