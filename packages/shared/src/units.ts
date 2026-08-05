import { A4_HEIGHT_MM, A4_WIDTH_MM, CSS_DPI, MM_PER_INCH } from './constants.js';
import type { Margins, Orientation } from './schemas.js';

/** mm -> px (指定dpi基準。省略時はCSS基準の96dpi) */
export function mmToPx(mm: number, dpi: number = CSS_DPI): number {
  return (mm / MM_PER_INCH) * dpi;
}

/** px -> mm (指定dpi基準。省略時はCSS基準の96dpi) */
export function pxToMm(px: number, dpi: number = CSS_DPI): number {
  return (px / dpi) * MM_PER_INCH;
}

export interface PaperSizeMm {
  widthMm: number;
  heightMm: number;
}

/** A4の縦横に応じた紙面寸法(mm)を返す */
export function getA4SizeMm(orientation: Orientation): PaperSizeMm {
  return orientation === 'portrait'
    ? { widthMm: A4_WIDTH_MM, heightMm: A4_HEIGHT_MM }
    : { widthMm: A4_HEIGHT_MM, heightMm: A4_WIDTH_MM };
}

export interface PrintableAreaMm {
  widthMm: number;
  heightMm: number;
}

/** 余白を差し引いた印刷可能領域(mm)を返す */
export function getPrintableAreaMm(orientation: Orientation, margins: Margins): PrintableAreaMm {
  const { widthMm, heightMm } = getA4SizeMm(orientation);
  const w = widthMm - margins.left - margins.right;
  const h = heightMm - margins.top - margins.bottom;
  if (w <= 0 || h <= 0) {
    throw new Error('余白が用紙サイズを超えています');
  }
  return { widthMm: w, heightMm: h };
}

/** 印刷可能領域(mm)をdpi基準のpxへ変換 */
export function getPrintableAreaPx(
  orientation: Orientation,
  margins: Margins,
  dpi: number = CSS_DPI,
): { widthPx: number; heightPx: number } {
  const area = getPrintableAreaMm(orientation, margins);
  return {
    widthPx: mmToPx(area.widthMm, dpi),
    heightPx: mmToPx(area.heightMm, dpi),
  };
}
