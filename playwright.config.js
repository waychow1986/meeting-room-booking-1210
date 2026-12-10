// 端到端用例：对 AIDH_SERVICE_WEB_URL（本地默认 http://localhost:8080）运行，只用 Chromium（使用预装浏览器）。
import { defineConfig } from '@playwright/test';

const baseURL = (process.env.AIDH_SERVICE_WEB_URL || 'http://localhost:8080').replace(/\/+$/, '');

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: 4,
  retries: 0,
  reporter: [['list']],
  outputDir: process.env.TMPDIR ? `${process.env.TMPDIR}/pw-results` : 'test-results',
  use: {
    baseURL,
    browserName: 'chromium',
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
    trace: 'off',
    screenshot: 'off',
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
  },
  projects: [
    {
      name: 'desktop',
      testIgnore: /mobile\.spec\.js/,
      use: { viewport: { width: 1280, height: 800 } },
    },
    {
      name: 'mobile',
      testMatch: /mobile\.spec\.js/,
      use: { viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
    },
  ],
});
