import sharp from 'sharp';

/**
 * 描画結果(スクリーンショット)から「実際に何も描かれていない横帯」を検出する。
 *
 * §6.2 は分割位置の最優先候補として「セクション間の余白」を挙げているが、
 * DOMの矩形だけからこれを判定するのは難しい(ラッパー要素が余白ごと覆ってしまう、
 * 余白がpaddingなのかmarginなのか区別できない等)。実際に描かれたピクセルを見るほうが
 * サイトの実装方法に依存せず確実なため、描画結果から直接検出する。
 */
export interface BlankBand {
  /** CSSピクセル単位のページ先頭からのオフセット */
  start: number;
  end: number;
  height: number;
}

/** 解析時に横方向へ縮小する幅。行が一様かどうかの判定にはこの程度で十分 */
const ANALYSIS_WIDTH = 120;
/** 解析画像の高さ上限(非常に長いページでのメモリ・CPU保護) */
const MAX_ANALYSIS_HEIGHT = 20_000;
/** 1行が「一様」とみなされるRGB各チャンネルの最大レンジ */
const UNIFORM_SPREAD_THRESHOLD = 8;
/** 分割候補として扱う空白帯の最小の高さ(CSSピクセル) */
const MIN_BAND_HEIGHT_PX = 40;

export async function detectBlankBands(
  imagePath: string,
  contentHeightPx: number,
): Promise<BlankBand[]> {
  if (!Number.isFinite(contentHeightPx) || contentHeightPx < MIN_BAND_HEIGHT_PX) return [];

  const targetHeight = Math.max(1, Math.min(Math.round(contentHeightPx), MAX_ANALYSIS_HEIGHT));
  /** 解析画像の1行が何CSSピクセルに相当するか */
  const pxPerRow = contentHeightPx / targetHeight;

  const { data, info } = await sharp(imagePath)
    .resize({ width: ANALYSIS_WIDTH, height: targetHeight, fit: 'fill' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width, channels } = info;
  if (channels < 3) return [];

  const minRunRows = Math.max(1, Math.round(MIN_BAND_HEIGHT_PX / pxPerRow));
  const bands: BlankBand[] = [];
  let runStart: number | null = null;

  const flush = (endRowExclusive: number): void => {
    if (runStart === null) return;
    if (endRowExclusive - runStart >= minRunRows) {
      const start = runStart * pxPerRow;
      const end = endRowExclusive * pxPerRow;
      bands.push({ start, end, height: end - start });
    }
    runStart = null;
  };

  for (let y = 0; y < targetHeight; y += 1) {
    const rowStart = y * width * channels;
    let minR = 255;
    let maxR = 0;
    let minG = 255;
    let maxG = 0;
    let minB = 255;
    let maxB = 0;

    for (let x = 0; x < width; x += 1) {
      const i = rowStart + x * channels;
      const r = data[i] ?? 0;
      const g = data[i + 1] ?? 0;
      const b = data[i + 2] ?? 0;
      if (r < minR) minR = r;
      if (r > maxR) maxR = r;
      if (g < minG) minG = g;
      if (g > maxG) maxG = g;
      if (b < minB) minB = b;
      if (b > maxB) maxB = b;
    }

    const spread = Math.max(maxR - minR, maxG - minG, maxB - minB);
    if (spread <= UNIFORM_SPREAD_THRESHOLD) {
      if (runStart === null) runStart = y;
    } else {
      flush(y);
    }
  }
  flush(targetHeight);

  return bands;
}
