import { chromium, type Browser } from 'playwright';
import { logger } from '../utils/logger.js';

/**
 * Chromiumインスタンスはプロセス全体で1つを共有し、ジョブごとに独立した
 * BrowserContext(§8: ジョブ単位の分離)を作成する。
 */
let browserPromise: Promise<Browser> | null = null;

export async function getBrowser(): Promise<Browser> {
  if (!browserPromise) {
    browserPromise = chromium.launch({
      headless: true,
      args: ['--disable-dev-shm-usage'],
    });
    logger.info('chromium_launching');
  }
  return browserPromise;
}

export async function closeBrowser(): Promise<void> {
  if (!browserPromise) return;
  const browser = await browserPromise;
  browserPromise = null;
  await browser.close().catch((err) => logger.warn('chromium_close_failed', { error: String(err) }));
  logger.info('chromium_closed');
}
