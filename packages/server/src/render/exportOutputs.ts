import fs from 'node:fs/promises';
import path from 'node:path';
import type { Browser } from 'playwright';
import sharp from 'sharp';
import { PDFDocument } from 'pdf-lib';
import { getA4SizeMm, type Margins, type Orientation } from '@printfit/shared';
import { logger } from '../utils/logger.js';

export interface ExportMetadata {
  title: string;
  sourceUrl?: string;
  fetchedAt?: string;
}

export interface ExportResult {
  pdfPath: string;
  pagePngPaths: string[];
  pageCount: number;
}

/**
 * A4合成ドキュメント(wrapperHtml)をPlaywrightで読み込み、PDFとページ単位PNGを生成する。
 * 生成に用いるPlaywrightページは外部ネットワークへ一切アクセスしない(すべての画像はdata URI埋め込み済み)。
 */
export async function exportWrapperToOutputs(
  browser: Browser,
  wrapperHtml: string,
  orientation: Orientation,
  printBackground: boolean,
  tempDir: string,
  metadata: ExportMetadata,
): Promise<ExportResult> {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  try {
    await page.setContent(wrapperHtml, { waitUntil: 'load', timeout: 30_000 });
    await page.emulateMedia({ media: 'print' });

    const pdfPath = path.join(tempDir, 'output.pdf');
    const pdfBuffer = await page.pdf({
      path: undefined,
      printBackground,
      preferCSSPageSize: true,
    });

    const taggedPdf = await applyPdfMetadata(pdfBuffer, metadata);
    await fs.writeFile(pdfPath, taggedPdf);

    const pageLocators = page.locator('.pf-page');
    const pageCount = await pageLocators.count();
    const pagePngPaths: string[] = [];
    for (let i = 0; i < pageCount; i += 1) {
      const pngPath = path.join(tempDir, `page-${i + 1}.png`);
      await pageLocators.nth(i).screenshot({ path: pngPath, type: 'png' });
      pagePngPaths.push(pngPath);
    }

    logger.info('outputs_exported', { pageCount, tempDir });
    return { pdfPath, pagePngPaths, pageCount };
  } finally {
    await context.close();
  }
}

export interface FlowingExportOptions {
  orientation: Orientation;
  margins: Margins;
  printBackground: boolean;
  headerTemplate?: string;
  footerTemplate?: string;
  tempDir: string;
  metadata: ExportMetadata;
  imageQuality: number;
}

/**
 * テキスト保持モード用: 単一の連続したHTMLドキュメントをChromiumのネイティブ印刷ページネーションで
 * A4複数ページへ自動改ページさせる。break-inside:avoidなどのCSSに従うため、見出し・表・画像などの
 * 途中で分割されにくい。ヘッダー/フッターはPlaywrightのheaderTemplate/footerTemplateで
 * 余白領域内に描画され、アプリ側の余白と二重に適用されることはない。
 */
export async function exportFlowingDocumentToOutputs(
  browser: Browser,
  documentHtml: string,
  options: FlowingExportOptions,
): Promise<ExportResult> {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  try {
    await page.setContent(documentHtml, { waitUntil: 'load', timeout: 30_000 });
    await page.emulateMedia({ media: 'print' });

    const { widthMm, heightMm } = getA4SizeMm(options.orientation);

    const pdfPath = path.join(options.tempDir, 'output.pdf');
    const pdfBuffer = await page.pdf({
      width: `${widthMm}mm`,
      height: `${heightMm}mm`,
      printBackground: options.printBackground,
      displayHeaderFooter: Boolean(options.headerTemplate || options.footerTemplate),
      headerTemplate: options.headerTemplate ?? '<span></span>',
      footerTemplate: options.footerTemplate ?? '<span></span>',
      margin: {
        top: `${options.margins.top}mm`,
        right: `${options.margins.right}mm`,
        bottom: `${options.margins.bottom}mm`,
        left: `${options.margins.left}mm`,
      },
    });

    const taggedPdf = await applyPdfMetadata(pdfBuffer, options.metadata);
    await fs.writeFile(pdfPath, taggedPdf);

    const pdfDoc = await PDFDocument.load(taggedPdf);
    const pageCount = pdfDoc.getPageCount();

    // PNGプレビューは近似値: 連続フローをPDFページ数で均等割りしてスライスする(PDFが正式な出力)
    const pagePngPaths = await generateApproximatePagePngs(page, options.tempDir, pageCount, options.imageQuality);

    logger.info('flowing_outputs_exported', { pageCount, tempDir: options.tempDir });
    return { pdfPath, pagePngPaths, pageCount };
  } finally {
    await context.close();
  }
}

async function generateApproximatePagePngs(
  page: import('playwright').Page,
  tempDir: string,
  pageCount: number,
  imageQuality: number,
): Promise<string[]> {
  if (pageCount <= 0) return [];
  const rawPath = path.join(tempDir, 'flowing-full.png');
  await page.screenshot({ path: rawPath, fullPage: true, type: 'png' });

  const meta = await sharp(rawPath).metadata();
  const totalHeight = meta.height ?? 0;
  const width = meta.width ?? 0;
  if (totalHeight === 0 || width === 0) return [];

  const sliceHeight = Math.floor(totalHeight / pageCount);
  const paths: string[] = [];
  for (let i = 0; i < pageCount; i += 1) {
    const top = i * sliceHeight;
    const height = i === pageCount - 1 ? totalHeight - top : sliceHeight;
    if (height <= 0) continue;
    const pngPath = path.join(tempDir, `page-${i + 1}.png`);
    await sharp(rawPath)
      .extract({ left: 0, top, width, height })
      .jpeg({ quality: imageQuality })
      .toFile(pngPath.replace(/\.png$/, '.jpg'));
    paths.push(pngPath.replace(/\.png$/, '.jpg'));
  }
  await fs.rm(rawPath, { force: true }).catch(() => undefined);
  return paths;
}

/** pdf-libを用いてタイトル・作成日時・出典URLをPDFメタデータへ付与する(§5.5) */
export async function applyPdfMetadata(pdfBytes: Uint8Array, metadata: ExportMetadata): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdfBytes);
  doc.setTitle(metadata.title);
  doc.setProducer('PrintFit A4 WebPage');
  doc.setCreator('PrintFit A4 WebPage');
  doc.setCreationDate(new Date());
  doc.setModificationDate(new Date());
  if (metadata.sourceUrl) {
    doc.setSubject(`出典: ${metadata.sourceUrl}`);
    doc.setKeywords([metadata.sourceUrl, metadata.fetchedAt ?? ''].filter(Boolean));
  }
  return doc.save();
}
