import type { Page, Route } from 'playwright';
import { SsrfBlockedError, validateExternalUrl } from '../security/ssrf.js';
import { logger } from '../utils/logger.js';

export interface BlockedRequestInfo {
  url: string;
  reasonCode: string;
}

export interface RequestGuardStats {
  totalBytes: number;
  blocked: BlockedRequestInfo[];
  oversizedResources: string[];
}

export interface RequestGuardOptions {
  maxBytesPerResource: number;
  maxTotalBytes: number;
}

/**
 * ページが発行するすべてのリクエスト(メインナビゲーション・サブリソース・リダイレクト先)を
 * 個別に横取りし、SSRF検証と最大レスポンスサイズ制限を適用する。
 *
 * リダイレクトの再検証: route.fetch({ maxRedirects: 0 }) で3xx応答をそのままブラウザへ中継すると、
 * Chromiumが次のリクエストとしてリダイレクト先URLへ新たにナビゲート/取得を行い、それが再びこの
 * page.route ハンドラを通過するため、リダイレクト段ごとに自動的にSSRF検証がかかる。
 */
export function attachRequestGuard(page: Page, options: RequestGuardOptions): RequestGuardStats {
  const stats: RequestGuardStats = { totalBytes: 0, blocked: [], oversizedResources: [] };

  page.route('**/*', async (route: Route) => {
    const request = route.request();
    const rawUrl = request.url();

    if (rawUrl.startsWith('data:') || rawUrl.startsWith('blob:') || rawUrl.startsWith('about:')) {
      await route.continue();
      return;
    }

    try {
      await validateExternalUrl(rawUrl);
    } catch (err) {
      const reasonCode = err instanceof SsrfBlockedError ? err.reasonCode : 'blocked_unknown';
      stats.blocked.push({ url: rawUrl, reasonCode });
      logger.warn('request_blocked', { url: rawUrl, reasonCode });
      await route.abort('blockedbyclient');
      return;
    }

    if (stats.totalBytes >= options.maxTotalBytes) {
      stats.blocked.push({ url: rawUrl, reasonCode: 'job_total_size_exceeded' });
      await route.abort('blockedbyclient');
      return;
    }

    try {
      const response = await route.fetch({ maxRedirects: 0 });
      const body = await response.body();
      if (body.length > options.maxBytesPerResource) {
        stats.oversizedResources.push(rawUrl);
        stats.blocked.push({ url: rawUrl, reasonCode: 'resource_too_large' });
        await route.abort('blockedbyclient');
        return;
      }
      stats.totalBytes += body.length;
      await route.fulfill({ response, body });
    } catch (err) {
      logger.debug('request_fetch_error', { url: rawUrl, error: String(err) });
      try {
        await route.abort('failed');
      } catch {
        // ルートが既に処理済みの場合は無視
      }
    }
  });

  return stats;
}
