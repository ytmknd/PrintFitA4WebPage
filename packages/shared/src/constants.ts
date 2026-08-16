/** 物理定数・既定値。すべての寸法は内部的にmmを基準とする。 */

export const MM_PER_INCH = 25.4;
/** CSS基準DPI(1px = 1/96 inch)。screen描画のpx<->mm換算に使用 */
export const CSS_DPI = 96;

export const A4_WIDTH_MM = 210;
export const A4_HEIGHT_MM = 297;

export const DEFAULT_MARGIN_MM = 10;
export const MIN_MARGIN_MM = 0;
export const MAX_MARGIN_MM = 50;
/** これ未満の余白は用紙の印刷不能領域と衝突しやすいため警告を出す */
export const SAFE_MARGIN_WARNING_THRESHOLD_MM = 5;

export const DEFAULT_VIEWPORT_WIDTH_PX = 1280;
export const MIN_VIEWPORT_WIDTH_PX = 320;
export const MAX_VIEWPORT_WIDTH_PX = 3840;

export const DEFAULT_SCALE_PERCENT = 100;
export const MIN_SCALE_PERCENT = 25;
export const MAX_SCALE_PERCENT = 200;

/**
 * 見たまま優先モードでページ画像を書き出す際のJPEG品質。
 * 文字の輪郭にノイズ(モスキートノイズ)が出ないことを優先し、既定は最高品質とする。
 * ファイルサイズを抑えたい場合は画面から下げられる。
 */
export const DEFAULT_IMAGE_QUALITY = 100;
export const MIN_IMAGE_QUALITY = 30;
export const MAX_IMAGE_QUALITY = 100;

/** WYSIWYGモードのスクリーンショット解像度倍率(高DPI相当)。メモリ上限のため2倍を既定・上限とする */
export const DEFAULT_DEVICE_SCALE_FACTOR = 2;
export const MAX_DEVICE_SCALE_FACTOR = 3;

export const DEFAULT_LOAD_TIMEOUT_MS = 30_000;
export const MAX_LOAD_TIMEOUT_MS = 120_000;

export const DEFAULT_MAX_PROCESSING_TIME_MS = 90_000;
export const MAX_MAX_PROCESSING_TIME_MS = 300_000;

export const DEFAULT_MAX_PAGES = 100;
export const HARD_MAX_PAGES = 300;

/** 単一ページの実寸上限。フルページスクリーンショットのメモリ/デコード負荷を抑えるための安全上限 */
export const DEFAULT_MAX_PAGE_HEIGHT_PX = 100_000;

export const DEFAULT_MAX_RESPONSE_BYTES = 50 * 1024 * 1024; // 50MB/リソース
export const DEFAULT_MAX_TOTAL_RESPONSE_BYTES = 300 * 1024 * 1024; // 300MB/ジョブ

export const DEFAULT_CONCURRENCY = 1;
export const MAX_CONCURRENCY = 2;

export const DEFAULT_JOB_TTL_MS = 30 * 60 * 1000; // 30分
export const JOB_SWEEP_INTERVAL_MS = 60 * 1000;

export const DEFAULT_COOKIE_CONSENT_WAIT_MS = 0;
export const MAX_COOKIE_CONSENT_WAIT_MS = 60_000;

export const MAX_HTML_UPLOAD_BYTES = 20 * 1024 * 1024; // 20MB

export const MAX_AUTO_SCROLL_STEPS = 100;

/** 蛍光ペン・アンダーライン・四角囲みアノテーションの上限件数(ジョブ全体) */
export const MAX_ANNOTATIONS_PER_JOB = 500;
/** アノテーションの最小サイズ(mm)。誤クリックによる極小要素の生成を防ぐ */
export const MIN_ANNOTATION_SIZE_MM = 2;
/** アンダーラインの既定の太さ(mm) */
export const DEFAULT_UNDERLINE_THICKNESS_MM = 3;
