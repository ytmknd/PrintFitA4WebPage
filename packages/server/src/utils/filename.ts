import path from 'node:path';

const RESERVED_WINDOWS_NAMES = new Set([
  'CON',
  'PRN',
  'AUX',
  'NUL',
  'COM1',
  'COM2',
  'COM3',
  'COM4',
  'COM5',
  'COM6',
  'COM7',
  'COM8',
  'COM9',
  'LPT1',
  'LPT2',
  'LPT3',
  'LPT4',
  'LPT5',
  'LPT6',
  'LPT7',
  'LPT8',
  'LPT9',
]);

// eslint-disable-next-line no-control-regex -- ファイル名から制御文字を意図的に除去するための正規表現
const CONTROL_CHARS_REGEX = new RegExp('[\\u0000-\\u001f\\u007f]', 'g');

/**
 * 任意の文字列を、Windows/macOS/Linuxいずれでも安全なファイル名断片へ正規化する。
 * パス区切り文字・制御文字・予約デバイス名・前後の空白やドットを除去する。
 */
export function sanitizeFileNameSegment(
  input: string,
  options: { maxLength?: number; fallback?: string } = {},
): string {
  const fallback = options.fallback ?? 'file';
  const maxLength = options.maxLength ?? 80;

  if (!input) return fallback;

  let name = input.normalize('NFKC');
  name = name.replace(/[/\\]/g, '_');
  name = name.replace(CONTROL_CHARS_REGEX, '');
  name = name.replace(/[<>:"|?*]/g, '_');
  // ".." のような連続ドットはパストラバーサル文字列を想起させるため潰す(単一のファイル名断片としては
  // 危険ではないが、念のため防御的に除去する)
  name = name.replace(/\.{2,}/g, '_');
  name = name.trim().replace(/\s+/g, ' ');
  name = name.replace(/^\.+/, '').replace(/[. ]+$/, '');

  if (!name) name = fallback;
  if (name.length > maxLength) name = name.slice(0, maxLength).trim();
  if (!name) name = fallback;

  const base = name.split('.')[0]?.toUpperCase() ?? '';
  if (RESERVED_WINDOWS_NAMES.has(base)) {
    name = `_${name}`;
  }

  return name;
}

/** タイトル・種別・拡張子から安全な出力ファイル名を組み立てる */
export function buildOutputFileName(title: string, suffix: string, ext: string): string {
  const safeTitle = sanitizeFileNameSegment(title, { maxLength: 60, fallback: 'printfit-a4' });
  const safeSuffix = sanitizeFileNameSegment(suffix, { maxLength: 30, fallback: '' });
  const safeExt = ext.replace(/^\./, '').replace(/[^a-zA-Z0-9]/g, '');
  const parts = [safeTitle, safeSuffix].filter(Boolean);
  return `${parts.join('_')}.${safeExt || 'bin'}`;
}

/**
 * Content-Dispositionヘッダーの値を組み立てる。
 * 日本語ファイル名などASCII外の文字はHTTPヘッダーへ直接埋め込めない(Node側で例外になる)ため、
 * ASCII限定の`filename`フォールバックと、RFC 5987準拠のUTF-8`filename*`を併記する。
 */
export function contentDispositionHeader(fileName: string): string {
  const asciiFallback = fileName.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, "'") || 'download';
  const encoded = encodeURIComponent(fileName);
  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encoded}`;
}

/**
 * パストラバーサル対策: 解決後のパスが baseDir 配下に収まっていることを確認する。
 * 収まっていない場合は例外を投げる。
 */
export function assertPathInsideBase(baseDir: string, targetPath: string): string {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(baseDir, targetPath);
  const relative = path.relative(resolvedBase, resolvedTarget);
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error('不正なパスが指定されました');
  }
  return resolvedTarget;
}
