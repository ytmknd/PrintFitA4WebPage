/// <reference lib="dom" />
import path from 'node:path';
import fs from 'node:fs/promises';
import sharp from 'sharp';
import type { Browser } from 'playwright';
import { getPrintableAreaMm, HARD_MAX_PAGES } from '@printfit/shared';
import type { JobRecord } from '../jobs/types.js';
import { addLog, addWarning } from '../jobs/jobStore.js';
import { config } from '../config.js';
import { prepareRenderPage } from './navigate.js';
import { extractBlockRects, extractLowResImageRects, type LowResImageRect } from './domExtract.js';
import { computeSplitPositionsWithManualPrefix, findOversizedBlocks } from './pagination.js';
import { detectBlankBands } from './blankBands.js';
import { buildA4WrapperHtml, computeContentAreaLayout, type WrapperPageSpec } from './composeDocument.js';
import { exportWrapperToOutputs } from './exportOutputs.js';
import { MAX_AUTO_SCROLL_STEPS } from '@printfit/shared';

export class TooManyPagesError extends Error {
  readonly code = 'too_many_pages';
  constructor(
    public readonly actual: number,
    public readonly limit: number,
  ) {
    super(`ページ数が上限を超えています (${actual} > ${limit})`);
  }
}

interface PageBoundary {
  pageNumber: number;
  y0: number;
  y1: number;
}

async function resolveManualBreakPositions(
  page: import('playwright').Page,
  manualBreaks: JobRecord['paginationRule']['manualBreaks'],
): Promise<number[]> {
  const positions: number[] = [];
  for (const brk of manualBreaks) {
    const y = await page
      .evaluate(
        ({ selector, position }) => {
          const el = document.querySelector(selector);
          if (!el) return null;
          const rect = el.getBoundingClientRect();
          const top = rect.top + window.scrollY;
          const bottom = rect.bottom + window.scrollY;
          return position === 'before' ? top : bottom;
        },
        { selector: brk.selector, position: brk.position },
      )
      .catch(() => null);
    if (typeof y === 'number') positions.push(y);
  }
  return Array.from(new Set(positions)).sort((a, b) => a - b);
}

function buildBoundaries(contentHeightPx: number, splitYs: number[]): PageBoundary[] {
  const marks = [0, ...splitYs, contentHeightPx];
  const boundaries: PageBoundary[] = [];
  for (let i = 0; i < marks.length - 1; i += 1) {
    const y0 = marks[i]!;
    const y1 = marks[i + 1]!;
    if (y1 <= y0) continue;
    boundaries.push({ pageNumber: boundaries.length + 1, y0, y1 });
  }
  return boundaries;
}

/** §2.1 / §6.2 見たまま優先モード: screen描画のスクリーンショットをA4ページへ分割合成する */
export async function renderWysiwygMode(job: JobRecord, browser: Browser): Promise<void> {
  const deviceScaleFactor = job.pageSettings.deviceScaleFactor;
  const hiddenSelectors = job.hiddenElements.map((h) => h.selector);

  addLog(job.id, 'info', 'ページを読み込んでいます (見たまま優先モード)');

  const prepared = await prepareRenderPage(browser, job.source, job.renderingSettings, deviceScaleFactor, {
    maxPageHeightPx: config.maxPageHeightPx,
    autoScrollMaxSteps: MAX_AUTO_SCROLL_STEPS,
    hiddenSelectors,
  });

  const { page, context, heightPx, widthPx, documentTitle, imagesFailed, guardStats } = prepared;

  job.documentTitle = documentTitle || (job.source.type === 'url' ? job.source.url : '無題のドキュメント');
  job.fetchedAt = new Date().toISOString();
  if (job.source.type === 'url') job.sourceUrl = job.source.url;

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

  addLog(job.id, 'info', 'レイアウト情報を取得しています');
  const blocks = await extractBlockRects(page);
  const lowResImages = await extractLowResImageRects(page);

  const printableAreaMm = getPrintableAreaMm(job.pageSettings.orientation, job.pageSettings.margins);
  const baseMmPerPx = printableAreaMm.widthMm / job.renderingSettings.viewportWidthPx;
  const effectiveMmPerPx = baseMmPerPx * (job.pageSettings.scalePercent / 100);
  const layoutMm = computeContentAreaLayout(
    job.pageSettings.orientation,
    job.pageSettings.margins,
    job.pageSettings,
  );
  const printableHeightContentPx = layoutMm.contentHeightMm / effectiveMmPerPx;

  // プレビュー上での分割線ドラッグに必要な寸法情報(クライアントで再計算せず共有する)
  job.layout = {
    pageWidthMm: layoutMm.pageWidthMm,
    pageHeightMm: layoutMm.pageHeightMm,
    contentTopMm: layoutMm.contentTopMm,
    contentLeftMm: layoutMm.contentLeftMm,
    contentWidthMm: layoutMm.contentWidthMm,
    contentHeightMm: layoutMm.contentHeightMm,
    mmPerSourcePx: effectiveMmPerPx,
    pageContentHeightSourcePx: printableHeightContentPx,
    totalContentHeightSourcePx: heightPx,
  };

  // 分割前にページ数の下限を見積もり、明らかに上限超過なら撮影前に打ち切る
  const minPossiblePages = Math.ceil(heightPx / printableHeightContentPx);
  if (minPossiblePages > job.renderingSettings.maxPages) {
    await context.close().catch(() => undefined);
    throw new TooManyPagesError(
      minPossiblePages,
      Math.min(job.renderingSettings.maxPages, HARD_MAX_PAGES),
    );
  }

  const oversizedBlocks = findOversizedBlocks(blocks, printableHeightContentPx);
  for (const block of oversizedBlocks.slice(0, 20)) {
    const handling = job.paginationRule.oversizedElementHandling;
    addWarning(job.id, {
      severity: handling === 'warn' ? 'error' : 'warning',
      code: 'oversized_element',
      message: `印刷可能領域より大きい要素があります(種別: ${block.kind}, 処理方法: ${handling})`,
    });
  }

  // 空白帯の検出には実際の描画結果が必要なため、分割位置の計算より先に撮影する
  addLog(job.id, 'info', '全体スクリーンショットを取得しています');
  const rawScreenshotPath = path.join(job.tempDir, 'full-page.png');
  await page.screenshot({ path: rawScreenshotPath, fullPage: true, type: 'png' });

  addLog(job.id, 'info', '分割位置を計算しています');
  let splitYs: number[];
  if (job.paginationRule.strategy === 'manual' && job.paginationRule.manualBreaks.length > 0) {
    splitYs = await resolveManualBreakPositions(page, job.paginationRule.manualBreaks);
  } else {
    const blankBands = await detectBlankBands(rawScreenshotPath, heightPx).catch(() => []);
    splitYs = computeSplitPositionsWithManualPrefix(
      heightPx,
      printableHeightContentPx,
      blocks,
      job.paginationRule.manualSplitPositionsPx,
      { blankBands },
    );
  }

  await context.close();

  let boundaries = buildBoundaries(heightPx, splitYs);

  if (job.paginationRule.excludedPageNumbers.length > 0) {
    const excluded = new Set(job.paginationRule.excludedPageNumbers);
    boundaries = boundaries
      .filter((b) => !excluded.has(b.pageNumber))
      .map((b, idx) => ({ ...b, pageNumber: idx + 1 }));
  }

  if (boundaries.length > job.renderingSettings.maxPages) {
    throw new TooManyPagesError(
      boundaries.length,
      Math.min(job.renderingSettings.maxPages, HARD_MAX_PAGES),
    );
  }

  addLog(job.id, 'info', 'ページごとの画像を切り出しています');
  const scaledWidthPx = Math.max(1, Math.round(widthPx * deviceScaleFactor));
  const meta = await sharp(rawScreenshotPath).metadata();
  const actualImageWidth = meta.width ?? scaledWidthPx;
  const actualImageHeight = meta.height ?? Math.round(heightPx * deviceScaleFactor);

  const pageSpecs: WrapperPageSpec[] = [];
  const lowResPageNumbers: number[] = [];

  for (const boundary of boundaries) {
    const topPx = Math.min(Math.round(boundary.y0 * deviceScaleFactor), actualImageHeight - 1);
    const wantedHeightPx = Math.round((boundary.y1 - boundary.y0) * deviceScaleFactor);
    const sliceHeightPx = Math.max(1, Math.min(wantedHeightPx, actualImageHeight - topPx));

    const buffer = await sharp(rawScreenshotPath)
      .extract({ left: 0, top: topPx, width: Math.min(actualImageWidth, scaledWidthPx), height: sliceHeightPx })
      .jpeg({ quality: job.pageSettings.imageQuality })
      .toBuffer();

    // このページ範囲に、表示サイズに対して本来の解像度が不足している<img>が含まれるか判定する
    const hasLowResImage = lowResImages.some(
      (img: LowResImageRect) => img.top < boundary.y1 && img.bottom > boundary.y0,
    );
    if (hasLowResImage) {
      lowResPageNumbers.push(boundary.pageNumber);
    }

    pageSpecs.push({
      contentHtml: `<img src="data:image/jpeg;base64,${buffer.toString('base64')}" alt="page-${boundary.pageNumber}" />`,
      annotations: job.annotations.filter((a) => a.pageNumber === boundary.pageNumber),
    });
  }

  if (lowResPageNumbers.length > 0) {
    addWarning(job.id, {
      severity: 'warning',
      code: 'low_resolution',
      message: `画像解像度が不足している可能性があるページがあります: ${lowResPageNumbers.join(', ')}`,
    });
  }

  const wrapperHtml = buildA4WrapperHtml({
    orientation: job.pageSettings.orientation,
    margins: job.pageSettings.margins,
    pageSettings: job.pageSettings,
    documentTitle: job.documentTitle,
    sourceUrl: job.sourceUrl,
    fetchedAt: job.fetchedAt,
    pages: pageSpecs,
  });

  addLog(job.id, 'info', 'PDF/PNGを生成しています');
  const result = await exportWrapperToOutputs(
    browser,
    wrapperHtml,
    job.pageSettings.orientation,
    job.pageSettings.printBackground,
    job.tempDir,
    { title: job.documentTitle ?? 'PrintFit A4 WebPage', sourceUrl: job.sourceUrl, fetchedAt: job.fetchedAt },
  );

  job.pdfPath = result.pdfPath;
  job.pagePngPaths = result.pagePngPaths;
  job.pages = boundaries.map((b) => ({
    pageNumber: b.pageNumber,
    widthMm: printableAreaMm.widthMm,
    heightMm: printableAreaMm.heightMm,
    overflow: false,
    lowResolution: lowResPageNumbers.includes(b.pageNumber),
    splitPositionsPx: [b.y0, b.y1],
  }));

  await fs.rm(rawScreenshotPath, { force: true }).catch(() => undefined);

  addLog(job.id, 'info', `完了しました (${job.pages.length}ページ)`);
}
