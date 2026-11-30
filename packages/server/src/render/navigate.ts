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
  const context = await browser.newContext({
    viewport: { width: renderingSettings.viewportWidthPx, height: 1000 },
    javaScriptEnabled: renderingSettings.javascriptEnabled,
    deviceScaleFactor,
    ignoreHTTPSErrors: false,
    serviceWorkers: 'block',
  });
  // 開発時(tsx/esbuild の keepNames)は page.evaluate に渡す関数内に __name(...) 呼び出しが
  // 挿入されるが、ブラウザ側には定義が無いため ReferenceError になる。何もしない shim を用意する。
  await context.addInitScript(
    'if (typeof globalThis.__name !== "function") { globalThis.__name = function (fn) { return fn; }; }',
  );
  return context;
}

/** networkidle タイムアウト後、load を待つ猶予時間 */
const LOAD_GRACE_MS = 5_000;

/**
 * networkidle 待ちがタイムアウトしても、ページ本体が読み込めていれば処理を続行してよいか判定する。
 * 広告・トラッキングタグの多いサイトでは通信が途切れず networkidle に到達しないため、
 * 本体(DOM)が読み込めている場合はタイムアウトをエラーにしない。
 */
async function canProceedAfterNetworkIdleTimeout(
  page: Page,
  source: SourceInput,
  settings: RenderingSettings,
  err: unknown,
): Promise<boolean> {
  if (settings.waitUntil !== 'networkidle') return false;
  if (!String(err).includes('Timeout')) return false;
  if (source.type === 'url' && page.url() === 'about:blank') return false;

  const readyState = await page.evaluate(() => document.readyState).catch(() => null);
  if (readyState !== 'interactive' && readyState !== 'complete') return false;

  if (readyState === 'interactive') {
    await page.waitForLoadState('load', { timeout: LOAD_GRACE_MS }).catch(() => undefined);
  }
  logger.warn('networkidle_timeout_proceeding', {
    url: source.type === 'url' ? source.url : '(html)',
    readyState,
    timeoutMs: settings.timeoutMs,
  });
  return true;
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
    if (await canProceedAfterNetworkIdleTimeout(page, source, settings, err)) {
      return;
    }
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
 * - convert-static: ヘッダーなど本文の一部である固定要素はstaticへ変換して通常配置化し、
 *   フローティングボタンや広告バナーなど印刷物として意味を持たない浮遊要素は非表示にする
 * - hide-duplicates: 現在の画面上の位置に固定した上でabsolute化し、分割後の全ページへの重複表示を防ぐ
 *
 * 元々見えていない要素(サイズ0x0 / visibility:hidden / opacity:0)は対象から除外する。
 * 強制的に位置や表示状態を変えると、本来閉じられているポップアップ等が意図せず出現してしまうため。
 */
async function handleFixedElements(
  page: Page,
  mode: RenderingSettings['fixedElementHandling'],
): Promise<number> {
  if (mode === 'keep') return 0;

  return page.evaluate((handlingMode) => {
    const viewportWidth = window.innerWidth || document.documentElement.clientWidth;
    const viewportHeight = window.innerHeight || document.documentElement.clientHeight;

    /**
     * 通常配置へ変換すべき「本文の一部」ではなく、非表示にすべき「浮遊要素」かを判定する。
     * sticky要素は通常フロー内に場所を持つ実コンテンツなので、常に変換側として扱う。
     */
    const isFloatingWidget = (position: string, rect: DOMRect): boolean => {
      if (position === 'sticky') return false;
      // 画面外へ退避している要素(閉じたドロワーやスライドインパネルなど)
      if (
        rect.right <= 0 ||
        rect.bottom <= 0 ||
        rect.left >= viewportWidth ||
        rect.top >= viewportHeight
      ) {
        return true;
      }
      // 画面の一角を占めるだけの小さな要素(フローティングボタン・チャットウィジェットなど)
      if (rect.width < viewportWidth * 0.4 && rect.height < viewportHeight * 0.4) return true;
      // 画面下端に貼り付いた帯(広告バナー・Cookie同意バーなど)
      if (rect.top > viewportHeight * 0.5 && rect.bottom >= viewportHeight * 0.9) return true;
      return false;
    };

    const all = Array.from(document.querySelectorAll<HTMLElement>('body *'));
    let count = 0;
    for (const el of all) {
      const cs = window.getComputedStyle(el);
      if (cs.position !== 'fixed' && cs.position !== 'sticky') continue;
      if (cs.visibility === 'hidden' || cs.opacity === '0') continue;

      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;

      let applied: string;
      if (handlingMode === 'convert-static') {
        if (isFloatingWidget(cs.position, rect)) {
          el.style.setProperty('display', 'none', 'important');
          applied = 'hidden';
        } else {
          el.style.setProperty('position', 'static', 'important');
          applied = 'static';
        }
      } else {
        el.style.setProperty('position', 'absolute', 'important');
        el.style.setProperty('top', `${rect.top + window.scrollY}px`, 'important');
        el.style.setProperty('left', `${rect.left + window.scrollX}px`, 'important');
        applied = 'absolute';
      }
      el.dataset.printfitFixedHandled = applied;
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
  // JavaScript無効時は addInitScript が実行されないため、読み込み後にも __name shim を入れる(文字列評価なので変換対象外)
  await page
    .evaluate('if (typeof globalThis.__name !== "function") { globalThis.__name = function (fn) { return fn; }; }')
    .catch(() => undefined);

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
