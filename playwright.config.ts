import { defineConfig } from '@playwright/test';

const origin = 'http://127.0.0.1:3100';

export default defineConfig({
  testDir: './tests/browser',
  timeout: 90_000,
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
      LEADS_DATABASE_URL: 'postgresql://test-leads:test@report-fixture.invalid/tracktoken?sslmode=require',
      UPSTASH_REDIS_REST_URL: 'https://journey-redis.invalid',
      UPSTASH_REDIS_REST_TOKEN: 'browser-test-token',
      REPORT_RATE_LIMIT_SECRET: 'browser-test-key-with-at-least-32-bytes',
      REPORT_CLIENT_IP_HEADER: '',
      REPORT_SCENARIO_APPROVALS: '[]',
      GEMINI_API_KEY: 'browser-test-key',
      AI_INTAKE_MODEL: 'gemini-3.5-flash-lite',
      AI_DAILY_BUDGET_USD: '5',
      EMAIL_FROM: 'test@tracktoken.example',
      RESEND_API_KEY: 're_browser_test_key',
      NODE_OPTIONS: [process.env.NODE_OPTIONS, '--require=./tests/fixtures/report-fetch.cjs'].filter(Boolean).join(' '),
    },
  },
});
