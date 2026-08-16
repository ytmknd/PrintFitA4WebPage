import type { Browser } from 'playwright';
import { getPrintableAreaMm, MAX_AUTO_SCROLL_STEPS } from '@printfit/shared';
import type { JobRecord } from '../jobs/types.js';
import { addLog, addWarning } from '../jobs/jobStore.js';
import { config } from '../config.js';
import { prepareRenderPage } from './navigate.js';
import { serializeForTextPreserve } from './domSerialize.js';
import { resolveCssUrls, stripMediaPrintBlocks } from './cssUtils.js';
import { formatSourceUrlForDisplay } from './composeDocument.js';
import { exportFlowingDocumentToOutputs } from './exportOutputs.js';

function escapeHtmlAttr(input: string): string {
  return input.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** 表示する内容が無い場合は undefined を返す(ヘッダー/フッター領域そのものを確保しないため) */
function buildHeaderTemplate(job: JobRecord): string | undefined {
  if (!job.pageSettings.header.enabled) return undefined;
  const text = job.pageSettings.header.text || job.documentTitle || '';
  return `<div style="font-size:9px;width:100%;padding:0 5mm;color:#333;">${escapeHtmlAttr(text)}</div>`;
}

/** 表示する内容が無い場合は undefined を返す(ヘッダー/フッター領域そのものを確保しないため) */
function buildFooterTemplate(job: JobRecord): string | undefined {
  const parts: string[] = [];
  if (job.pageSettings.footer.enabled && job.pageSettings.footer.text) {
    parts.push(escapeHtmlAttr(job.pageSettings.footer.text));
  }
  if (job.pageSettings.showDocumentTitle && job.documentTitle) {
    parts.push(escapeHtmlAttr(job.documentTitle));
  }
  if (job.pageSettings.showSourceUrl && job.sourceUrl) {
    parts.push(escapeHtmlAttr(formatSourceUrlForDisplay(job.sourceUrl, job.pageSettings.urlWrapMode)));
  }
  if (job.pageSettings.showFetchedAt && job.fetchedAt) {
    parts.push(`取得日時: ${escapeHtmlAttr(job.fetchedAt)}`);
  }
  if (job.pageSettings.showPrintedAt) {
    parts.push(`印刷日時: ${escapeHtmlAttr(new Date().toISOString())}`);
  }
  const left = parts.join(' ｜ ');
  const pageNumHtml = job.pageSettings.showPageNumber
    ? '<span class="pageNumber"></span>/<span class="totalPages"></span>'
    : '';

  if (!left && !pageNumHtml) return undefined;

  return `<div style="font-size:8px;width:100%;padding:0 5mm;color:#555;display:flex;justify-content:space-between;gap:4mm;">
    <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${left}</span>
    <span style="flex-shrink:0;">${pageNumHtml}</span>
  </div>`;
}

/** §2.2 / §6.3 テキスト保持モード: 選択・検索・コピー可能なHTMLとして再構成する */
export async function renderTextPreserveMode(job: JobRecord, browser: Browser): Promise<void> {
  const hiddenSelectors = job.hiddenElements.map((h) => h.selector);

  addLog(job.id, 'info', 'ページを読み込んでいます (テキスト保持モード)');

  if (job.annotations.length > 0) {
    addWarning(job.id, {
      severity: 'warning',
      code: 'annotations_unsupported_in_text_preserve',
      message:
        '蛍光ペン・アンダーライン・四角囲みのアノテーションはテキスト保持モードでは反映されません' +
        '(見たまま優先モードでのみ利用できます)。',
    });
  }

  const prepared = await prepareRenderPage(browser, job.source, job.renderingSettings, 1, {
    maxPageHeightPx: config.maxPageHeightPx,
    autoScrollMaxSteps: MAX_AUTO_SCROLL_STEPS,
    hiddenSelectors,
  });

  const { page, context, documentTitle, imagesFailed, guardStats } = prepared;

  job.documentTitle = documentTitle || (job.source.type === 'url' ? job.source.url : '無題のドキュメント');
  job.fetchedAt = new Date().toISOString();
  if (job.source.type === 'url') job.sourceUrl = job.source.url;

  addLog(job.id, 'info', 'DOMとスタイルを再構成しています');
  const serialized = await serializeForTextPreserve(page);
  const baseUrl = job.source.type === 'url' ? job.source.url : 'about:blank';

  await context.close();

  if (imagesFailed.length > 0) {
    addWarning(job.id, {
      severity: 'warning',
      code: 'image_load_failed',
      message: `${imagesFailed.length}件の画像の読み込みに失敗しました`,
    });
  }
  if (guardStats.blocked.length > 0) {
    addWarning(job.id, {
      severity: 'info',
      code: 'resource_blocked',
      message: `${guardStats.blocked.length}件のリソース取得を安全のためブロックしました`,
    });
  }
  if (serialized.failedStylesheets.length > 0) {
    addWarning(job.id, {
      severity: 'warning',
      code: 'stylesheet_load_failed',
      message: `${serialized.failedStylesheets.length}件の外部スタイルシートを取得できませんでした`,
    });
  }
  if (serialized.overflowCount > 0) {
    addWarning(job.id, {
      severity: serialized.overflowCount > 10 ? 'error' : 'warning',
      code: 'content_overflow',
      message: `内容が枠からはみ出して欠落している可能性のある要素が${serialized.overflowCount}件あります`,
    });
  }

  const lowFidelityScore =
    serialized.overflowCount +
    serialized.canvasCount * 3 +
    serialized.iframeCount * 2 +
    (imagesFailed.length > 3 ? 3 : 0);

  if (lowFidelityScore >= 8) {
    addWarning(job.id, {
      severity: 'warning',
      code: 'low_fidelity_text_mode',
      message:
        'このページはテキスト保持モードでの再現性が低い可能性があります。' +
        '見たまま優先モードの利用をご検討ください。',
    });
  }

  addLog(job.id, 'info', 'CSSを解決・無効化しています(対象サイトの@media printを隔離)');
  let combinedCss = resolveCssUrls(serialized.combinedCss, baseUrl);
  combinedCss = stripMediaPrintBlocks(combinedCss);

  const printCss = `
    *, *::before, *::after { box-sizing: border-box; }
    html, body { margin: 0 !important; padding: 0 !important; background: #ffffff; }
    h1, h2, h3, h4, h5, h6, table, tr, thead, tbody, figure, img, pre, blockquote, li, dt, dd {
      break-inside: avoid;
    }
    img, table, pre, video, canvas, iframe { max-width: 100%; }
    a[href] { color: inherit; text-decoration: underline; }
  `;

  const finalHtml = `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8" />
<title>${escapeHtmlAttr(job.documentTitle ?? 'PrintFit A4 WebPage')}</title>
<style>${combinedCss}\n${printCss}</style>
</head>
<body>${serialized.bodyHtml}</body>
</html>`;

  addLog(job.id, 'info', 'PDF/PNGを生成しています(ネイティブ改ページ)');
  const result = await exportFlowingDocumentToOutputs(browser, finalHtml, {
    orientation: job.pageSettings.orientation,
    margins: job.pageSettings.margins,
    printBackground: job.pageSettings.printBackground,
    headerTemplate: buildHeaderTemplate(job),
    footerTemplate: buildFooterTemplate(job),
    tempDir: job.tempDir,
    imageQuality: job.pageSettings.imageQuality,
    metadata: { title: job.documentTitle ?? 'PrintFit A4 WebPage', sourceUrl: job.sourceUrl, fetchedAt: job.fetchedAt },
  });

  job.pdfPath = result.pdfPath;
  job.pagePngPaths = result.pagePngPaths;
  job.reconstructedHtmlPath = undefined;
  // 分割はChromiumのネイティブ改ページに委ねるため、ドラッグ調整用の寸法情報は提供しない
  // (見たまま優先モードから切り替えた際に古い情報が残らないよう明示的に消す)
  job.layout = undefined;

  const printableAreaMm = getPrintableAreaMm(job.pageSettings.orientation, job.pageSettings.margins);
  job.pages = Array.from({ length: result.pageCount }, (_, idx) => ({
    pageNumber: idx + 1,
    widthMm: printableAreaMm.widthMm,
    heightMm: printableAreaMm.heightMm,
    overflow: serialized.overflowCount > 0,
    lowResolution: false,
  }));

  addLog(job.id, 'info', `完了しました (${job.pages.length}ページ, 近似)`);
}
