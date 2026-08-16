import type {
  Annotation,
  HiddenElementRule,
  JobStatus,
  LayoutInfo,
  PageInfo,
  PageSettings,
  PaginationRule,
  ProcessingLog,
  RenderingSettings,
  SourceInput,
  Warning,
} from '@printfit/shared';

/** サーバー内部で保持するジョブの完全な状態。API応答用のPrintJobViewはこのサブセット */
export interface JobRecord {
  id: string;
  status: JobStatus;
  source: SourceInput;
  pageSettings: PageSettings;
  renderingSettings: RenderingSettings;
  paginationRule: PaginationRule;
  hiddenElements: HiddenElementRule[];
  annotations: Annotation[];
  warnings: Warning[];
  logs: ProcessingLog[];
  pages: PageInfo[];
  layout?: LayoutInfo;
  documentTitle?: string;
  fetchedAt?: string;
  sourceUrl?: string;
  errorCode?: string;
  errorMessage?: string;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;

  /** 以下はAPIレスポンスには含めない内部専用フィールド */
  tempDir: string;
  pdfPath?: string;
  pagePngPaths: string[];
  reconstructedHtmlPath?: string;
}

export class JobNotFoundError extends Error {
  readonly code = 'job_not_found';
  constructor(id: string) {
    super(`ジョブが見つかりません: ${id}`);
  }
}
