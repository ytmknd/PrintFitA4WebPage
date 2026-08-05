/**
 * 対象サイト自身の @media print ルールを無効化(隔離)するための簡易CSSユーティリティ。
 * フルCSSパーサーは導入せず、波括弧の対応を数える軽量スキャナーで
 * `@media print { ... }` および `@media print, ... { ... }` ブロックのみを検出して除去する。
 * ネストした@media内の入れ子ブロックにも対応する。
 */
export function stripMediaPrintBlocks(css: string): string {
  const mediaPrintStart = /@media\s+([^{]*\bprint\b[^{]*)\{/gi;
  let result = '';
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = mediaPrintStart.exec(css)) !== null) {
    const blockStart = match.index;
    const braceOpenIndex = match.index + match[0].length - 1;

    let depth = 1;
    let i = braceOpenIndex + 1;
    while (i < css.length && depth > 0) {
      if (css[i] === '{') depth += 1;
      else if (css[i] === '}') depth -= 1;
      i += 1;
    }

    result += css.slice(lastIndex, blockStart);
    lastIndex = i;
    mediaPrintStart.lastIndex = i;
  }

  result += css.slice(lastIndex);
  return result;
}

/** CSS内の相対url()参照を絶対URLへ解決する(data:等はそのまま維持) */
export function resolveCssUrls(css: string, baseUrl: string): string {
  return css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (fullMatch, quote: string, url: string) => {
    const trimmed = url.trim();
    if (
      trimmed.startsWith('data:') ||
      trimmed.startsWith('blob:') ||
      trimmed.startsWith('#') ||
      /^https?:\/\//i.test(trimmed)
    ) {
      return fullMatch;
    }
    try {
      const absolute = new URL(trimmed, baseUrl).toString();
      return `url(${quote}${absolute}${quote})`;
    } catch {
      return fullMatch;
    }
  });
}
