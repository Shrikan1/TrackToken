import { defineConfig } from '@playwright/test';

const origin = 'http://127.0.0.1:3100';

export default defineConfig({
  testDir: './tests/browser',
  outputDir: '.next/playwright-results',
  use: {
    baseURL: origin,
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE },
  },
  webServer: {
    command: 'node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3100',
    url: `${origin}/calculator`,
    env: {
      APP_URL: 'https://tracktoken.example',
      DATABASE_URL: 'postgresql://test:test@report-fixture.invalid/tracktoken?sslmode=require',
      NODE_OPTIONS: [process.env.NODE_OPTIONS, '--require=./tests/fixtures/report-fetch.cjs'].filter(Boolean).join(' '),
    },
  },
});
