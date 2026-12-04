import { defineConfig } from '@playwright/test';

const port = 3017;
const origin = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: './tests/editorial',
  outputDir: process.env.MOOD_LOG_DESIGN_OUTPUT || 'test-results/editorial',
  use: { baseURL: origin, serviceWorkers: 'block' },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
  webServer: {
    command: `npm run dev -- --host 127.0.0.1 --port ${port} --strictPort`,
    url: origin,
    reuseExistingServer: false,
    env: {
      VITE_FIREBASE_PROJECT_ID: 'mood-log-visual-fixture',
      VITE_FIREBASE_API_KEY: 'fixture-only',
      VITE_FIREBASE_AUTH_DOMAIN: 'fixture.invalid',
      VITE_FIREBASE_STORAGE_BUCKET: 'fixture.invalid',
      VITE_FIREBASE_MESSAGING_SENDER_ID: '000000000000',
      VITE_FIREBASE_APP_ID: '1:000000000000:web:visual-fixture',
      VITE_USE_FIREBASE_EMULATORS: 'false',
      VITE_AI_FEATURES_ENABLED: 'true',
      VITE_FIREBASE_MEASUREMENT_ID: '',
    },
  },
});
