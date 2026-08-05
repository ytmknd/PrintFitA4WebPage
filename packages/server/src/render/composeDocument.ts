import type { Margins, Orientation, PageSettings } from '@printfit/shared';
import { getA4SizeMm } from '@printfit/shared';

/** ヘッダー/フッター帯として確保する高さ(mm)。本文と重ならないよう印刷可能領域から差し引く */
export const HEADER_BAND_MM = 8;
export const FOOTER_BAND_MM = 8;

export interface ContentAreaLayout {
  orientation: Orientation;
  pageWidthMm: number;
  pageHeightMm: number;
  contentWidthMm: number;
  contentHeightMm: number;
  contentTopMm: number;
  contentLeftMm: number;
  headerBandMm: number;
  footerBandMm: number;
}

/**
 * フッター帯を確保する必要があるか。
 * ここで拾い漏れた項目があると、フッターに描画されるのに帯が確保されず本文と重なるため、
 * buildA4WrapperHtml のフッター生成条件と必ず一致させること。
 */
function hasFooterContent(pageSettings: PageSettings): boolean {
  return (
    pageSettings.footer.enabled ||
    pageSettings.showPageNumber ||
    pageSettings.showDocumentTitle ||
    pageSettings.showSourceUrl ||
    pageSettings.showFetchedAt ||
    pageSettings.showPrintedAt
  );
}

/** 用紙・余白・ヘッダー/フッター有無から、本文コンテンツ領域のレイアウト(mm)を計算する */
export function computeContentAreaLayout(
  orientation: Orientation,
  margins: Margins,
  pageSettings: PageSettings,
): ContentAreaLayout {
  const { widthMm, heightMm } = getA4SizeMm(orientation);
  const headerBandMm = pageSettings.header.enabled ? HEADER_BAND_MM : 0;
  const footerBandMm = hasFooterContent(pageSettings) ? FOOTER_BAND_MM : 0;

  const contentWidthMm = widthMm - margins.left - margins.right;
  const contentHeightMm = heightMm - margins.top - margins.bottom - headerBandMm - footerBandMm;

  if (contentWidthMm <= 0 || contentHeightMm <= 0) {
    throw new Error('余白とヘッダー/フッターの設定により印刷可能領域がなくなりました');
  }

  return {
    orientation,
    pageWidthMm: widthMm,
    pageHeightMm: heightMm,
    contentWidthMm,
    contentHeightMm,
    contentTopMm: margins.top + headerBandMm,
    contentLeftMm: margins.left,
    headerBandMm,
    footerBandMm,
  };
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatSourceUrlForDisplay(url: string, mode: 'wrap' | 'truncate', maxLength = 90): string {
  if (mode === 'wrap' || url.length <= maxLength) return url;
  const headLen = Math.floor(maxLength * 0.6);
  const tailLen = maxLength - headLen - 1;
  return `${url.slice(0, headLen)}…${url.slice(url.length - tailLen)}`;
}

export interface WrapperPageSpec {
  /** 本文領域に配置する内部HTML(既に印刷可能領域サイズへ収まるよう構成済みであること) */
  contentHtml: string;
  overflow?: boolean;
}

export interface WrapperBuildOptions {
  orientation: Orientation;
  margins: Margins;
  pageSettings: PageSettings;
  documentTitle?: string;
  sourceUrl?: string;
  fetchedAt?: string;
  pages: WrapperPageSpec[];
  /** テキスト保持モードで注入する再構成済みCSS(WYSIWYGモードでは不要) */
  extraHeadStyle?: string;
}

/**
 * §7 ブラウザ印刷要件を満たすA4ページ合成ドキュメントを構築する。
 * @pageでA4寸法・余白0(内部でmm単位のpaddingとして自前管理し、余白の二重適用を防ぐ)を指定し、
 * break-after: page でページ境界を制御する。操作UIは一切含まないため、印刷/PDF化時に
 * アプリの操作画面を非表示にする処理も不要。
 */
export function buildA4WrapperHtml(options: WrapperBuildOptions): string {
  const layout = computeContentAreaLayout(options.orientation, options.margins, options.pageSettings);
  const printedAt = new Date().toISOString();
  const total = options.pages.length;

  const pagesHtml = options.pages
    .map((p, idx) => {
      const pageNumber = idx + 1;
      const headerHtml = options.pageSettings.header.enabled
        ? `<div class="pf-header">${escapeHtml(options.pageSettings.header.text || options.documentTitle || '')}</div>`
        : '';

      const footerParts: string[] = [];
      if (options.pageSettings.footer.enabled && options.pageSettings.footer.text) {
        footerParts.push(escapeHtml(options.pageSettings.footer.text));
      }
      if (options.pageSettings.showDocumentTitle && options.documentTitle) {
        footerParts.push(escapeHtml(options.documentTitle));
      }
      if (options.pageSettings.showSourceUrl && options.sourceUrl) {
        footerParts.push(
          escapeHtml(formatSourceUrlForDisplay(options.sourceUrl, options.pageSettings.urlWrapMode)),
        );
      }
      if (options.pageSettings.showFetchedAt && options.fetchedAt) {
        footerParts.push(`取得日時: ${escapeHtml(options.fetchedAt)}`);
      }
      if (options.pageSettings.showPrintedAt) {
        footerParts.push(`印刷日時: ${escapeHtml(printedAt)}`);
      }

      const footerLine = footerParts.join(' ｜ ');
      const pageNumberHtml = options.pageSettings.showPageNumber
        ? `<span class="pf-pagenum">${pageNumber} / ${total}</span>`
        : '';

      const footerHtml =
        footerLine || pageNumberHtml
          ? `<div class="pf-footer"><span class="pf-footer-text">${footerLine}</span>${pageNumberHtml}</div>`
          : '';

      const overflowClass = p.overflow ? ' pf-overflow' : '';

      return `
        <section class="pf-page${overflowClass}" data-page-number="${pageNumber}">
          ${headerHtml}
          <div class="pf-content" style="top:${layout.contentTopMm}mm;left:${layout.contentLeftMm}mm;width:${layout.contentWidthMm}mm;height:${layout.contentHeightMm}mm;">
            ${p.contentHtml}
          </div>
          ${footerHtml}
        </section>`;
    })
    .join('\n');

  return `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(options.documentTitle ?? 'PrintFit A4 WebPage')}</title>
<style>
  @page { size: ${layout.pageWidthMm}mm ${layout.pageHeightMm}mm; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #ffffff; }
  .pf-page {
    position: relative;
    width: ${layout.pageWidthMm}mm;
    height: ${layout.pageHeightMm}mm;
    overflow: hidden;
    background: #ffffff;
    break-after: page;
    break-inside: avoid;
  }
  .pf-page:last-child { break-after: auto; }
  .pf-header {
    position: absolute;
    top: ${options.margins.top}mm;
    left: ${options.margins.left}mm;
    right: ${options.margins.right}mm;
    height: ${HEADER_BAND_MM}mm;
    font-size: 9pt;
    color: #333;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    border-bottom: 0.2mm solid #ccc;
  }
  .pf-content {
    position: absolute;
    overflow: hidden;
  }
  .pf-content img { width: 100%; display: block; }
  .pf-footer {
    position: absolute;
    bottom: ${options.margins.bottom}mm;
    left: ${options.margins.left}mm;
    right: ${options.margins.right}mm;
    height: ${FOOTER_BAND_MM}mm;
    font-size: 8pt;
    color: #555;
    border-top: 0.2mm solid #ccc;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 4mm;
    white-space: nowrap;
    overflow: hidden;
  }
  .pf-footer-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1; }
  .pf-pagenum { flex-shrink: 0; }
  .pf-overflow .pf-content { outline: 0.5mm solid #e53935; }
  ${options.extraHeadStyle ?? ''}
</style>
</head>
<body>
${pagesHtml}
</body>
</html>`;
}
