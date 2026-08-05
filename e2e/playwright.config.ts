import { defineConfig } from '@playwright/test';

/**
 * §16.3 E2Eテスト設定。
 * フィクスチャ配信用サーバー(port 5000)とPrintFit A4 WebPage本体(port 3000, ビルド済み)を
 * それぞれ起動してからテストを実行する。
 * PRINTFIT_TEST_ALLOW_HOSTS=localhost は結合テスト同様、ローカルフィクスチャへの到達を
 * 許可するための結合テスト専用フラグ(ssrf.ts参照)。
 */
export default defineConfig({
  testDir: './tests',
  timeout: 90_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:3000',
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'node fixtureServer.mjs',
      port: 5000,
      reuseExistingServer: !process.env.CI,
      timeout: 15_000,
    },
    {
      command: 'node ../packages/server/dist/index.js',
      port: 3000,
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
      env: {
        PORT: '3000',
        PRINTFIT_TEST_ALLOW_HOSTS: 'localhost',
      },
    },
  ],
});
