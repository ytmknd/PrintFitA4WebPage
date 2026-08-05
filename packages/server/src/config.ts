import os from 'node:os';
import path from 'node:path';
import {
  DEFAULT_CONCURRENCY,
  DEFAULT_JOB_TTL_MS,
  DEFAULT_MAX_PAGE_HEIGHT_PX,
  DEFAULT_MAX_RESPONSE_BYTES,
  DEFAULT_MAX_TOTAL_RESPONSE_BYTES,
  MAX_CONCURRENCY,
} from '@printfit/shared';

function envInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) ? n : fallback;
}

export const config = {
  port: envInt('PORT', 3000),
  host: process.env.HOST ?? '0.0.0.0',
  /**
   * 同一オリジンとみなすフロントエンドのオリジン一覧(CSRF対策のOrigin検証に使用)。
   * 既定では本番構成のポート(3000)に加え、`npm run dev`時のVite開発サーバー(5173)も許可する。
   */
  allowedOrigins: (
    process.env.ALLOWED_ORIGINS ?? `http://localhost:${envInt('PORT', 3000)},http://localhost:5173`
  )
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  tempRootDir: process.env.PRINTFIT_TMP_DIR ?? path.join(os.tmpdir(), 'printfit-a4'),
  jobTtlMs: envInt('JOB_TTL_MS', DEFAULT_JOB_TTL_MS),
  concurrency: Math.min(envInt('RENDER_CONCURRENCY', DEFAULT_CONCURRENCY), MAX_CONCURRENCY),
  maxResponseBytesPerResource: envInt('MAX_RESPONSE_BYTES', DEFAULT_MAX_RESPONSE_BYTES),
  maxTotalResponseBytesPerJob: envInt('MAX_TOTAL_RESPONSE_BYTES', DEFAULT_MAX_TOTAL_RESPONSE_BYTES),
  maxPageHeightPx: envInt('MAX_PAGE_HEIGHT_PX', DEFAULT_MAX_PAGE_HEIGHT_PX),
  telemetryEnabled: false,
} as const;
