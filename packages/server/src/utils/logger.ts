/**
 * 開発者向けログ。Cookie・認証情報・機密ヘッダーは決して出力しない(§8, §9)。
 * 利用者向けのエラーメッセージは別途 errors.ts で日本語の安全なメッセージへ変換する。
 */
type Level = 'debug' | 'info' | 'warn' | 'error';

const REDACTED = '[redacted]';
const SENSITIVE_KEYS = new Set(['cookie', 'set-cookie', 'authorization', 'proxy-authorization']);

export function redactHeaders(headers: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(headers)) {
    out[key] = SENSITIVE_KEYS.has(key.toLowerCase()) ? REDACTED : value;
  }
  return out;
}

function write(level: Level, message: string, meta?: Record<string, unknown>): void {
  const entry = {
    ts: new Date().toISOString(),
    level,
    message,
    ...(meta ?? {}),
  };
  const line = JSON.stringify(entry);
  if (level === 'error') {
    // eslint-disable-next-line no-console
    console.error(line);
  } else {
    // eslint-disable-next-line no-console
    console.log(line);
  }
}

export const logger = {
  debug: (message: string, meta?: Record<string, unknown>) => write('debug', message, meta),
  info: (message: string, meta?: Record<string, unknown>) => write('info', message, meta),
  warn: (message: string, meta?: Record<string, unknown>) => write('warn', message, meta),
  error: (message: string, meta?: Record<string, unknown>) => write('error', message, meta),
};
