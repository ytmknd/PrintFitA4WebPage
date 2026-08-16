import { z } from 'zod';
import {
  MAX_MARGIN_MM,
  MIN_MARGIN_MM,
  MAX_SCALE_PERCENT,
  MIN_SCALE_PERCENT,
  MAX_IMAGE_QUALITY,
  MIN_IMAGE_QUALITY,
  MAX_VIEWPORT_WIDTH_PX,
  MIN_VIEWPORT_WIDTH_PX,
  MAX_LOAD_TIMEOUT_MS,
  MAX_MAX_PROCESSING_TIME_MS,
  MAX_COOKIE_CONSENT_WAIT_MS,
  HARD_MAX_PAGES,
  DEFAULT_MARGIN_MM,
  DEFAULT_SCALE_PERCENT,
  DEFAULT_IMAGE_QUALITY,
  DEFAULT_VIEWPORT_WIDTH_PX,
  DEFAULT_LOAD_TIMEOUT_MS,
  DEFAULT_MAX_PROCESSING_TIME_MS,
  DEFAULT_MAX_PAGES,
  DEFAULT_COOKIE_CONSENT_WAIT_MS,
  DEFAULT_DEVICE_SCALE_FACTOR,
  MAX_DEVICE_SCALE_FACTOR,
  MAX_ANNOTATIONS_PER_JOB,
  MIN_ANNOTATION_SIZE_MM,
} from './constants.js';

export const OutputModeSchema = z.enum(['wysiwyg', 'text-preserve']);
export type OutputMode = z.infer<typeof OutputModeSchema>;

export const OrientationSchema = z.enum(['portrait', 'landscape']);
export type Orientation = z.infer<typeof OrientationSchema>;

export const JobStatusSchema = z.enum([
  'queued',
  'loading',
  'rendering',
  'paginating',
  'completed',
  'failed',
]);
export type JobStatus = z.infer<typeof JobStatusSchema>;

export const WaitUntilSchema = z.enum(['load', 'domcontentloaded', 'networkidle']);
export type WaitUntil = z.infer<typeof WaitUntilSchema>;

export const FixedElementHandlingSchema = z.enum(['keep', 'convert-static', 'hide-duplicates']);
export type FixedElementHandling = z.infer<typeof FixedElementHandlingSchema>;

export const OversizedElementHandlingSchema = z.enum(['shrink', 'split', 'warn']);
export type OversizedElementHandling = z.infer<typeof OversizedElementHandlingSchema>;

export const UrlWrapModeSchema = z.enum(['wrap', 'truncate']);
export type UrlWrapMode = z.infer<typeof UrlWrapModeSchema>;

/** §5.1 入力 (SourceInput) */
export const SourceInputSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('url'), url: z.string().url().max(4096) }),
  z.object({ type: z.literal('html'), html: z.string().min(1).max(5_000_000) }),
  z.object({
    type: z.literal('file'),
    html: z.string().min(1).max(5_000_000),
    fileName: z.string().max(255),
  }),
]);
export type SourceInput = z.infer<typeof SourceInputSchema>;

/** §5.2 用紙設定 (PageSettings) */
export const MarginsSchema = z.object({
  top: z.number().min(MIN_MARGIN_MM).max(MAX_MARGIN_MM).default(DEFAULT_MARGIN_MM),
  right: z.number().min(MIN_MARGIN_MM).max(MAX_MARGIN_MM).default(DEFAULT_MARGIN_MM),
  bottom: z.number().min(MIN_MARGIN_MM).max(MAX_MARGIN_MM).default(DEFAULT_MARGIN_MM),
  left: z.number().min(MIN_MARGIN_MM).max(MAX_MARGIN_MM).default(DEFAULT_MARGIN_MM),
});
export type Margins = z.infer<typeof MarginsSchema>;

export const PageSettingsSchema = z.object({
  orientation: OrientationSchema.default('portrait'),
  margins: MarginsSchema.default({ top: 10, right: 10, bottom: 10, left: 10 }),
  scalePercent: z.number().min(MIN_SCALE_PERCENT).max(MAX_SCALE_PERCENT).default(DEFAULT_SCALE_PERCENT),
  imageQuality: z.number().min(MIN_IMAGE_QUALITY).max(MAX_IMAGE_QUALITY).default(DEFAULT_IMAGE_QUALITY),
  deviceScaleFactor: z.number().min(1).max(MAX_DEVICE_SCALE_FACTOR).default(DEFAULT_DEVICE_SCALE_FACTOR),
  printBackground: z.boolean().default(true),
  // ヘッダー・フッター関連は既定ですべて無効。本文の再現を最優先し、
  // 元ページに無い情報(ページ番号・出典URL・日時など)は利用者が明示的に選んだ場合のみ付加する。
  showPageNumber: z.boolean().default(false),
  header: z.object({ enabled: z.boolean().default(false), text: z.string().max(200).default('') }).default({
    enabled: false,
    text: '',
  }),
  footer: z.object({ enabled: z.boolean().default(false), text: z.string().max(200).default('') }).default({
    enabled: false,
    text: '',
  }),
  showSourceUrl: z.boolean().default(false),
  showFetchedAt: z.boolean().default(false),
  showDocumentTitle: z.boolean().default(false),
  showPrintedAt: z.boolean().default(false),
  urlWrapMode: UrlWrapModeSchema.default('truncate'),
});
export type PageSettings = z.infer<typeof PageSettingsSchema>;

/** §6 レンダリング要件 (RenderingSettings) */
export const RenderingSettingsSchema = z.object({
  outputMode: OutputModeSchema.default('wysiwyg'),
  viewportWidthPx: z.number().int().min(MIN_VIEWPORT_WIDTH_PX).max(MAX_VIEWPORT_WIDTH_PX).default(
    DEFAULT_VIEWPORT_WIDTH_PX,
  ),
  waitUntil: WaitUntilSchema.default('networkidle'),
  waitTimeMs: z.number().int().min(0).max(MAX_LOAD_TIMEOUT_MS).default(2000),
  javascriptEnabled: z.boolean().default(true),
  cookieConsentWaitMs: z.number().int().min(0).max(MAX_COOKIE_CONSENT_WAIT_MS).default(
    DEFAULT_COOKIE_CONSENT_WAIT_MS,
  ),
  autoScroll: z.boolean().default(true),
  waitForLazyImages: z.boolean().default(true),
  fixedElementHandling: FixedElementHandlingSchema.default('convert-static'),
  timeoutMs: z.number().int().min(1000).max(MAX_LOAD_TIMEOUT_MS).default(DEFAULT_LOAD_TIMEOUT_MS),
  maxProcessingTimeMs: z
    .number()
    .int()
    .min(5000)
    .max(MAX_MAX_PROCESSING_TIME_MS)
    .default(DEFAULT_MAX_PROCESSING_TIME_MS),
  maxPages: z.number().int().min(1).max(HARD_MAX_PAGES).default(DEFAULT_MAX_PAGES),
});
export type RenderingSettings = z.infer<typeof RenderingSettingsSchema>;

/** §5.4 編集: 改ページ・分割ルール (PaginationRule) */
export const ManualBreakSchema = z.object({
  id: z.string(),
  selector: z.string().min(1).max(1000),
  position: z.enum(['before', 'after']),
});
export type ManualBreak = z.infer<typeof ManualBreakSchema>;

export const PaginationRuleSchema = z.object({
  strategy: z.enum(['auto', 'manual']).default('auto'),
  manualBreaks: z.array(ManualBreakSchema).default([]),
  oversizedElementHandling: OversizedElementHandlingSchema.default('split'),
  excludedPageNumbers: z.array(z.number().int().min(1)).default([]),
  /**
   * プレビュー上でドラッグ調整された分割位置(元ページのCSSピクセル, 昇順)。
   * 先頭からの「確定済みの分割位置」として扱われ、最後の要素より後ろのページは
   * 自動計算で続きが求められる(1箇所直すたびに以降を全て指定し直さずに済むようにするため)。
   */
  manualSplitPositionsPx: z.array(z.number().min(0)).max(500).default([]),
});
export type PaginationRule = z.infer<typeof PaginationRuleSchema>;

/** §5.4 編集: 非表示要素ルール (HiddenElementRule) */
export const HiddenElementRuleSchema = z.object({
  id: z.string(),
  selector: z.string().min(1).max(1000),
  label: z.string().max(200).optional(),
  createdAt: z.string(),
});
export type HiddenElementRule = z.infer<typeof HiddenElementRuleSchema>;

/**
 * §5.4 編集: 蛍光ペン・アンダーライン・四角囲みのアノテーション (Annotation)
 * 見たまま優先モードのみで有効(テキスト保持モードはChromiumのネイティブページネーションに
 * 委ねており、固定のページ寸法/座標系を持たないため、アノテーションの重畳描画ができない)。
 * 座標はページ左上を原点とするmm単位(用紙全体基準。印刷可能領域ではなく用紙そのもの)。
 */
export const AnnotationTypeSchema = z.enum(['highlight', 'underline', 'box']);
export type AnnotationType = z.infer<typeof AnnotationTypeSchema>;

export const AnnotationSchema = z.object({
  id: z.string(),
  pageNumber: z.number().int().min(1),
  type: AnnotationTypeSchema,
  xMm: z.number().min(0),
  yMm: z.number().min(0),
  widthMm: z.number().min(MIN_ANNOTATION_SIZE_MM).max(1000),
  heightMm: z.number().min(MIN_ANNOTATION_SIZE_MM).max(1000),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .default('#ffeb3b'),
  createdAt: z.string(),
});
export type Annotation = z.infer<typeof AnnotationSchema>;

/** §14 Warning */
export const WarningSchema = z.object({
  id: z.string(),
  severity: z.enum(['info', 'warning', 'error']),
  code: z.string(),
  message: z.string(),
  pageNumber: z.number().int().min(1).optional(),
  elementSelector: z.string().optional(),
});
export type Warning = z.infer<typeof WarningSchema>;

/** §14 ProcessingLog */
export const ProcessingLogSchema = z.object({
  id: z.string(),
  timestamp: z.string(),
  level: z.enum(['debug', 'info', 'warning', 'error']),
  message: z.string(),
});
export type ProcessingLog = z.infer<typeof ProcessingLogSchema>;

/** §14 OutputArtifact */
export const ArtifactTypeSchema = z.enum(['page-png', 'pdf', 'settings-json']);
export type ArtifactType = z.infer<typeof ArtifactTypeSchema>;

export const OutputArtifactSchema = z.object({
  id: z.string(),
  jobId: z.string(),
  type: ArtifactTypeSchema,
  pageNumber: z.number().int().min(1).optional(),
  sizeBytes: z.number().int().min(0),
  createdAt: z.string(),
});
export type OutputArtifact = z.infer<typeof OutputArtifactSchema>;

/** POST /api/jobs のリクエストボディ */
export const CreateJobRequestSchema = z.object({
  source: SourceInputSchema,
  pageSettings: PageSettingsSchema.partial().optional(),
  renderingSettings: RenderingSettingsSchema.partial().optional(),
  paginationRule: PaginationRuleSchema.partial().optional(),
});
export type CreateJobRequest = z.infer<typeof CreateJobRequestSchema>;

/** PATCH /api/jobs/:id/settings のリクエストボディ */
export const UpdateSettingsRequestSchema = z.object({
  pageSettings: PageSettingsSchema.partial().optional(),
  renderingSettings: RenderingSettingsSchema.partial().optional(),
  paginationRule: PaginationRuleSchema.partial().optional(),
  hiddenElements: z.array(HiddenElementRuleSchema).optional(),
  annotations: z.array(AnnotationSchema).max(MAX_ANNOTATIONS_PER_JOB).optional(),
});
export type UpdateSettingsRequest = z.infer<typeof UpdateSettingsRequestSchema>;

/** §14 PrintJob (APIレスポンス用ビュー) */
export const PageInfoSchema = z.object({
  pageNumber: z.number().int().min(1),
  widthMm: z.number(),
  heightMm: z.number(),
  overflow: z.boolean(),
  lowResolution: z.boolean(),
  splitPositionsPx: z.array(z.number()).optional(),
});
export type PageInfo = z.infer<typeof PageInfoSchema>;

/**
 * プレビュー上で分割位置をドラッグ調整するために必要な寸法情報(見たまま優先モードのみ)。
 * 元ページのCSSピクセルと紙面上のmmを相互変換するための係数をサーバー側で一度だけ計算し、
 * クライアントへ渡す(同じ計算式をクライアントに複製して食い違うのを避けるため)。
 */
export const LayoutInfoSchema = z.object({
  pageWidthMm: z.number(),
  pageHeightMm: z.number(),
  contentTopMm: z.number(),
  contentLeftMm: z.number(),
  contentWidthMm: z.number(),
  contentHeightMm: z.number(),
  /** 元ページの1CSSピクセルが紙面上で何mmになるか */
  mmPerSourcePx: z.number(),
  /** 1ページに収まる元ページの高さ(CSSピクセル) */
  pageContentHeightSourcePx: z.number(),
  /** 元ページ全体の高さ(CSSピクセル) */
  totalContentHeightSourcePx: z.number(),
});
export type LayoutInfo = z.infer<typeof LayoutInfoSchema>;

export const PrintJobViewSchema = z.object({
  id: z.string(),
  status: JobStatusSchema,
  source: SourceInputSchema,
  pageSettings: PageSettingsSchema,
  renderingSettings: RenderingSettingsSchema,
  paginationRule: PaginationRuleSchema,
  hiddenElements: z.array(HiddenElementRuleSchema),
  annotations: z.array(AnnotationSchema),
  warnings: z.array(WarningSchema),
  logs: z.array(ProcessingLogSchema),
  pages: z.array(PageInfoSchema),
  layout: LayoutInfoSchema.optional(),
  documentTitle: z.string().optional(),
  fetchedAt: z.string().optional(),
  sourceUrl: z.string().optional(),
  errorMessage: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
  expiresAt: z.string(),
});
export type PrintJobView = z.infer<typeof PrintJobViewSchema>;
