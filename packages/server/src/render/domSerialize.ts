/// <reference lib="dom" />
import type { Page } from 'playwright';

export interface SerializedDocument {
  bodyHtml: string;
  combinedCss: string;
  overflowCount: number;
  canvasCount: number;
  iframeCount: number;
  title: string;
  failedStylesheets: string[];
}

/**
 * §6.3 テキスト保持モード: screen media状態のDOMを、外部リソース参照を絶対URL化し
 * 外部スタイルシートをインライン化した上でシリアライズする。scriptは実行済みDOM状態のみを
 * 利用し、生成物にscriptタグは含めない(印刷用ドキュメントに元ページのJSを持ち込まない)。
 */
export async function serializeForTextPreserve(page: Page): Promise<SerializedDocument> {
  return page.evaluate(async () => {
    // 1. src/href属性をDOMプロパティ経由で絶対URLへ書き換える
    document.querySelectorAll('[src]').forEach((el) => {
      try {
        const abs = (el as unknown as { src: string }).src;
        if (abs) el.setAttribute('src', abs);
      } catch {
        /* noop */
      }
    });
    document.querySelectorAll('a[href], link[href]:not([rel~="stylesheet"])').forEach((el) => {
      try {
        const abs = (el as unknown as { href: string }).href;
        if (abs) el.setAttribute('href', abs);
      } catch {
        /* noop */
      }
    });
    document.querySelectorAll('[srcset]').forEach((el) => {
      const val = el.getAttribute('srcset');
      if (!val) return;
      const resolved = val
        .split(',')
        .map((part) => {
          const trimmed = part.trim();
          const spaceIdx = trimmed.lastIndexOf(' ');
          const urlPart = spaceIdx === -1 ? trimmed : trimmed.slice(0, spaceIdx);
          const descriptor = spaceIdx === -1 ? '' : trimmed.slice(spaceIdx);
          try {
            return new URL(urlPart, location.href).toString() + descriptor;
          } catch {
            return part;
          }
        })
        .join(', ');
      el.setAttribute('srcset', resolved);
    });

    // 2. インライン<style>と外部スタイルシートを収集・インライン化する
    const styleTexts: string[] = [];
    const failedStylesheets: string[] = [];

    document.querySelectorAll('style').forEach((styleEl) => {
      styleTexts.push(styleEl.textContent ?? '');
    });

    const linkEls = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel~="stylesheet"]'));
    for (const linkEl of linkEls) {
      const href = linkEl.href;
      try {
        const resp = await fetch(href, { credentials: 'omit' });
        let text = await resp.text();
        text = text.replace(
          /url\(\s*(['"]?)(?!data:)([^'")]+)\1\s*\)/gi,
          (m: string, q: string, url: string) => {
            try {
              return `url(${q}${new URL(url, href).toString()}${q})`;
            } catch {
              return m;
            }
          },
        );
        styleTexts.push(text);
      } catch {
        failedStylesheets.push(href);
      }
      linkEl.remove();
    }

    // 3. scriptタグは生成物に含めない
    document.querySelectorAll('script').forEach((s) => s.remove());
    document.querySelectorAll('noscript').forEach((s) => s.remove());

    // 4. overflowによる内容欠落の簡易検出(スキャン件数に上限を設ける)
    let overflowCount = 0;
    const all = document.querySelectorAll('body *');
    let scanCount = 0;
    for (const el of Array.from(all)) {
      if (scanCount >= 4000) break;
      scanCount += 1;
      const htmlEl = el as HTMLElement;
      const clippedV = htmlEl.scrollHeight - htmlEl.clientHeight > 4;
      const clippedH = htmlEl.scrollWidth - htmlEl.clientWidth > 4;
      if (!clippedV && !clippedH) continue;
      const cs = window.getComputedStyle(htmlEl);
      const overflowValues = [cs.overflow, cs.overflowY, cs.overflowX];
      if (overflowValues.some((v) => v === 'hidden' || v === 'auto' || v === 'scroll')) {
        overflowCount += 1;
      }
    }

    const canvasCount = document.querySelectorAll('canvas').length;
    const iframeCount = document.querySelectorAll('iframe').length;
    const bodyHtml = document.body ? document.body.innerHTML : document.documentElement.innerHTML;

    return {
      bodyHtml,
      combinedCss: styleTexts.join('\n'),
      overflowCount,
      canvasCount,
      iframeCount,
      title: document.title,
      failedStylesheets,
    };
  }) as Promise<SerializedDocument>;
}
