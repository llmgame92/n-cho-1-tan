// 通し試験（E2E）の設定。npm run e2e で、オンライン版（e2e/online）と1台で遊ぶ版（e2e/local）を
// 3つのブラウザ × 2つの画面幅で動かす。試験の書き方の決まりは e2e/support/test.js の先頭を参照。
import { defineConfig } from "@playwright/test";
import { LOCAL_PORT, LOCAL_URL, ONLINE_PORT, ONLINE_URL } from "./e2e/support/urls.js";

const MOBILE = { width: 390, height: 844 };
const PC = { width: 1280, height: 900 };

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.spec.js",
  globalSetup: "./e2e/support/global-setup.js",
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : 4,
  reporter: process.env.CI ? [["list"], ["github"]] : [["list"]],
  outputDir: "./test-results",
  use: {
    trace: "off",                     // 既定は取らない（調べるときは npx playwright test --trace on）
    screenshot: "only-on-failure",
    actionTimeout: 15_000,
    navigationTimeout: 30_000
  },
  projects: [
    { name: "chromium-mobile", use: { browserName: "chromium", viewport: MOBILE, isMobile: true, hasTouch: true } },
    { name: "chromium-pc", use: { browserName: "chromium", viewport: PC } },
    // Firefox は isMobile に対応していないので、画面幅だけをスマホに合わせる
    { name: "firefox-mobile", use: { browserName: "firefox", viewport: MOBILE } },
    { name: "firefox-pc", use: { browserName: "firefox", viewport: PC } },
    { name: "webkit-mobile", use: { browserName: "webkit", viewport: MOBILE, isMobile: true, hasTouch: true } },
    { name: "webkit-pc", use: { browserName: "webkit", viewport: PC } }
  ],
  webServer: [
    {
      // core（Worker と Durable Objects）を wrangler dev で。画面の site/public も同じ場所から配る
      command: "node e2e/servers/online-server.mjs",
      url: `${ONLINE_URL}/api/health`,
      reuseExistingServer: false,
      timeout: 120_000,
      gracefulShutdown: { signal: "SIGTERM", timeout: 8_000 },
      stdout: "ignore",
      stderr: "pipe"
    },
    {
      command: "node e2e/servers/static-server.mjs",
      url: `${LOCAL_URL}/`,
      reuseExistingServer: false,
      timeout: 30_000,
      gracefulShutdown: { signal: "SIGTERM", timeout: 3_000 }
    }
  ],
  metadata: { onlinePort: ONLINE_PORT, localPort: LOCAL_PORT }
});
