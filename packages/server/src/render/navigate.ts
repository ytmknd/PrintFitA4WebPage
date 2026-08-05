/// <reference lib="dom" />
import type { Browser, BrowserContext, Page } from 'playwright';
import type { RenderingSettings, SourceInput } from '@printfit/shared';
import { logger } from '../utils/logger.js';
import { attachRequestGuard, type RequestGuardStats } from './requestGuard.js';
import { config } from '../config.js';

export class PageTooLongError extends Error {
  readonly code = 'page_too_long';
  constructor(public readonly heightPx: number, public readonly limitPx: number) {
    super(`ページの高さが上限を超えています (${heightPx}px > ${limitPx}px)`);
  }
}

export class NavigationTimeoutError extends Error {
  readonly code = 'navigation_timeout';
}

export class NavigationFailedError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export interface PreparedPage {
  context: BrowserContext;
  page: Page;
  guardStats: RequestGuardStats;
  heightPx: number;
  widthPx: number;
  documentTitle: string;
  fixedElementsHandled: number;
  imagesFailed: string[];
}

/** ジョブごとに独立したBrowserContextを作成する(§8: ジョブ単位の分離) */
export async function createIsolatedContext(
  browser: Browser,
  renderingSettings: RenderingSettings,
  deviceScaleFactor: number,
): Promise<BrowserContext> {
  return browser.newContext({
    viewport: { width: renderingSettings.viewportWidthPx, height: 1000 },
    javaScriptEnabled: renderingSettings.javascriptEnabled,
    deviceScaleFactor,
    ignoreHTTPSErrors: false,
    serviceWorkers: 'block',
  });
}

async function navigateToSource(page: Page, source: SourceInput, settings: RenderingSettings): Promise<void> {
  try {
    if (source.type === 'url') {
      await page.goto(source.url, {
        waitUntil: settings.waitUntil,
        timeout: settings.timeoutMs,
      });
    } else {
      await page.setContent(source.html, {
        waitUntil: settings.waitUntil,
        timeout: settings.timeoutMs,
      });
    }
  } catch (err) {
    const message = String(err);
    const lower = message.toLowerCase();
    if (lower.includes('err_blocked_by_client') || lower.includes('blockedbyclient')) {
      const blocked = new NavigationFailedError(
        'blocked_by_security_policy',
        '安全のためこのURLへのアクセスはブロックされました(内部ネットワークや許可されていないポートの可能性があります)',
      );
      blocked.cause = err;
      throw blocked;
    }
    if (message.includes('Timeout')) {
      const timeout = new NavigationTimeoutError('読み込みがタイムアウトしました');
      timeout.cause = err;
      throw timeout;
    }
    if (lower.includes('net::err_cert') || lower.includes('ssl')) {
      const sslErr = new NavigationFailedError('ssl_error', 'SSL/TLS証明書の検証に失敗しました');
      sslErr.cause = err;
      throw sslErr;
    }
    if (lower.includes('net::err_name_not_resolved')) {
      const dnsErr = new NavigationFailedError('dns_error', 'DNS解決に失敗しました。URLを確認してください');
      dnsErr.cause = err;
      throw dnsErr;
    }
    if (lower.includes('net::err_connection_refused')) {
      const refusedErr = new NavigationFailedError('connection_refused', 'サーバーに接続できませんでした');
      refusedErr.cause = err;
      throw refusedErr;
    }
    const genericErr = new NavigationFailedError('navigation_failed', 'ページの読み込みに失敗しました');
    genericErr.cause = err;
    throw genericErr;
  }
}

async function waitForFonts(page: Page, timeoutMs: number): Promise<void> {
  await Promise.race([
    page.evaluate(async () => {
      const fonts = (document as unknown as { fonts?: { ready?: Promise<unknown> } }).fonts;
      if (fonts?.ready) {
        await fonts.ready;
      }
    }),
    page.waitForTimeout(timeoutMs),
  ]).catch(() => undefined);
}

async function autoScrollPage(page: Page, maxSteps: number): Promise<void> {
  await page
    .evaluate(async (steps) => {
      await new Promise<void>((resolve) => {
        let step = 0;
        const distance = Math.max(200, Math.floor(window.innerHeight * 0.8));
        const timer = setInterval(() => {
          const before = window.scrollY;
          window.scrollBy(0, distance);
          step += 1;
          const reachedBottom =
            window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
          if (reachedBottom || step >= steps || window.scrollY === before) {
            clearInterval(timer);
            window.scrollTo(0, 0);
            resolve();
          }
        }, 120);
      });
    }, maxSteps)
    .catch(() => undefined);
}

async function waitForImages(page: Page, timeoutMs: number): Promise<string[]> {
  return Promise.race([
    page.evaluate(async () => {
      const imgs = Array.from(document.images);
      const failed: string[] = [];
      await Promise.all(
        imgs.map(
          (img) =>
            new Promise<void>((resolve) => {
              if (img.complete) {
                if (img.naturalWidth === 0) failed.push(img.src);
                resolve();
                return;
              }
              img.addEventListener('load', () => resolve(), { once: true });
              img.addEventListener(
                'error',
                () => {
                  failed.push(img.src);
                  resolve();
                },
                { once: true },
              );
            }),
        ),
      );
      return failed;
    }),
    page.waitForTimeout(timeoutMs).then(() => [] as string[]),
  ]).catch(() => [] as string[]);
}

/** アニメーション・動画・自動更新を停止し、印刷/キャプチャ時の見た目を安定させる */
async function freezeDynamicContent(page: Page): Promise<void> {
  await page
    .addStyleTag({
      content: `
        *, *::before, *::after {
          animation-play-state: paused !important;
          animation-delay: -1ms !important;
          transition: none !important;
          scroll-behavior: auto !important;
        }
        marquee { animation: none !important; }
      `,
    })
    .catch(() => undefined);

  await page
    .evaluate(() => {
      document.querySelectorAll('video').forEach((v) => {
        try {
          v.pause();
        } catch {
          /* noop */
        }
      });
      document.querySelectorAll('meta[http-equiv="refresh" i]').forEach((m) => m.remove());
    })
    .catch(() => undefined);
}

/**
 * 固定/sticky要素の扱いを設定に応じて変換する。
 * - keep: 何もしない
 * - convert-static: position:fixed/stickyをstaticへ変換し、通常配置化する
 * - hide-duplicates: 現在の画面上の位置に固定した上でabsolute化し、分割後の全ページへの重複表示を防ぐ
 * - hide: フローティングボタンや広告バナーなど、印刷物として意味を持たない固定要素を非表示にする
 *
 * サイズが0x0(元々非表示)の要素は対象から除外する。強制的に位置や表示状態を変えると、
 * 本来閉じられているポップアップ等が意図せず出現してしまうため。
 */
async function handleFixedElements(
  page: Page,
  mode: RenderingSettings['fixedElementHandling'],
): Promise<number> {
  if (mode === 'keep') return 0;

  return page.evaluate((handlingMode) => {
    const all = Array.from(document.querySelectorAll<HTMLElement>('body *'));
    let count = 0;
    for (const el of all) {
      const cs = window.getComputedStyle(el);
      if (cs.position !== 'fixed' && cs.position !== 'sticky') continue;

      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;

      if (handlingMode === 'hide') {
        el.style.setProperty('display', 'none', 'important');
      } else if (handlingMode === 'convert-static') {
        el.style.setProperty('position', 'static', 'important');
      } else {
        el.style.setProperty('position', 'absolute', 'important');
        el.style.setProperty('top', `${rect.top + window.scrollY}px`, 'important');
        el.style.setProperty('left', `${rect.left + window.scrollX}px`, 'important');
      }
      el.dataset.printfitFixedHandled = handlingMode;
      count += 1;
    }
    return count;
  }, mode);
}

export interface PrepareOptions {
  maxPageHeightPx: number;
  autoScrollMaxSteps: number;
  /** §5.4 非表示要素ルール。撮影/計測前に適用することでレイアウト計算にも反映される */
  hiddenSelectors?: string[];
}

async function applyHiddenElements(page: Page, selectors: string[]): Promise<void> {
  if (selectors.length === 0) return;
  await page
    .evaluate((sels) => {
      for (const sel of sels) {
        try {
          document.querySelectorAll(sel).forEach((el) => {
            (el as HTMLElement).style.setProperty('display', 'none', 'important');
          });
        } catch {
          /* 不正なセレクタは無視 */
        }
      }
    }, selectors)
    .catch(() => undefined);
}

/** §6.1: Playwrightによる取得の一連の手順をまとめて実行する */
export async function prepareRenderPage(
  browser: Browser,
  source: SourceInput,
  settings: RenderingSettings,
  deviceScaleFactor: number,
  opts: PrepareOptions,
): Promise<PreparedPage> {
  const context = await createIsolatedContext(browser, settings, deviceScaleFactor);
  const page = await context.newPage();

  await page.emulateMedia({ media: 'screen' });

  const guardStats = attachRequestGuard(page, {
    maxBytesPerResource: config.maxResponseBytesPerResource,
    maxTotalBytes: config.maxTotalResponseBytesPerJob,
  });

  await navigateToSource(page, source, settings);

  if (settings.waitTimeMs > 0) {
    await page.waitForTimeout(settings.waitTimeMs);
  }
  if (settings.cookieConsentWaitMs > 0) {
    await page.waitForTimeout(settings.cookieConsentWaitMs);
  }

  await applyHiddenElements(page, opts.hiddenSelectors ?? []);

  await waitForFonts(page, 5000);

  if (settings.autoScroll) {
    await autoScrollPage(page, opts.autoScrollMaxSteps);
  }

  const imagesFailed = settings.waitForLazyImages ? await waitForImages(page, 8000) : [];

  await freezeDynamicContent(page);

  const fixedElementsHandled = await handleFixedElements(page, settings.fixedElementHandling);

  const { heightPx, widthPx } = await page.evaluate(() => ({
    heightPx: Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight ?? 0),
    widthPx: Math.max(document.documentElement.scrollWidth, document.body?.scrollWidth ?? 0),
  }));

  const documentTitle = await page.title();

  if (heightPx > opts.maxPageHeightPx) {
    await context.close().catch(() => undefined);
    throw new PageTooLongError(heightPx, opts.maxPageHeightPx);
  }

  logger.info('page_prepared', { heightPx, widthPx, fixedElementsHandled });

  return { context, page, guardStats, heightPx, widthPx, documentTitle, fixedElementsHandled, imagesFailed };
}
