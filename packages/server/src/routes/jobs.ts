import { Router } from 'express';
import multer from 'multer';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  CreateJobRequestSchema,
  UpdateSettingsRequestSchema,
  MAX_HTML_UPLOAD_BYTES,
  PageSettingsSchema,
  RenderingSettingsSchema,
  PaginationRuleSchema,
  type CreateJobRequest,
} from '@printfit/shared';
import { createJob, deleteJob, requireJob, toView } from '../jobs/jobStore.js';
import { runJob } from '../jobs/renderRunner.js';
import { toUserFacingError } from '../utils/errors.js';
import { assertPathInsideBase, buildOutputFileName, contentDispositionHeader } from '../utils/filename.js';
import { logger } from '../utils/logger.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_HTML_UPLOAD_BYTES },
});

export const jobsRouter = Router();

function parseCreateJobBody(req: import('express').Request): CreateJobRequest {
  const isMultipart = req.is('multipart/form-data');
  if (!isMultipart) {
    return CreateJobRequestSchema.parse(req.body);
  }

  const body = req.body as Record<string, string | undefined>;
  const settings = body.settings ? JSON.parse(body.settings) : {};
  const file = (req as unknown as { file?: Express.Multer.File }).file;

  let source: CreateJobRequest['source'];
  if (body.sourceType === 'url' && body.url) {
    source = { type: 'url', url: body.url };
  } else if (file) {
    if (file.size > MAX_HTML_UPLOAD_BYTES) {
      throw new Error('アップロードされたファイルが大きすぎます');
    }
    source = {
      type: 'file',
      html: file.buffer.toString('utf-8'),
      fileName: file.originalname,
    };
  } else if (body.sourceType === 'html' && body.html) {
    source = { type: 'html', html: body.html };
  } else {
    throw new Error('入力が指定されていません(URL・HTML・ファイルのいずれかが必要です)');
  }

  return CreateJobRequestSchema.parse({ source, ...settings });
}

/** POST /api/jobs: URLまたはHTMLと設定を受け取りジョブを作成する */
jobsRouter.post('/', upload.single('file'), async (req, res) => {
  try {
    const request = parseCreateJobBody(req);
    const job = await createJob(request);
    void runJob(job.id);
    res.status(202).json({ job: toView(job) });
  } catch (err) {
    logger.warn('create_job_failed', { error: String(err) });
    const uf = toUserFacingError(err);
    res.status(err instanceof Error && err.name === 'ZodError' ? 400 : uf.httpStatus).json({
      error: { code: uf.code, message: err instanceof Error && err.name === 'ZodError' ? '入力内容が正しくありません' : uf.message },
    });
  }
});

/** GET /api/jobs/:id: 処理状況を取得する */
jobsRouter.get('/:id', (req, res) => {
  try {
    const job = requireJob(req.params.id);
    res.json({ job: toView(job) });
  } catch (err) {
    logger.warn('request_failed', { path: req.path, error: String(err) });
    const uf = toUserFacingError(err);
    res.status(uf.httpStatus).json({ error: { code: uf.code, message: uf.message } });
  }
});

/** GET /api/jobs/:id/preview: プレビュー情報(ページ一覧含む)を取得する */
jobsRouter.get('/:id/preview', (req, res) => {
  try {
    const job = requireJob(req.params.id);
    res.json({ job: toView(job) });
  } catch (err) {
    logger.warn('request_failed', { path: req.path, error: String(err) });
    const uf = toUserFacingError(err);
    res.status(uf.httpStatus).json({ error: { code: uf.code, message: uf.message } });
  }
});

/** GET /api/jobs/:id/pages/:pageNumber: ページ単位のPNG画像を取得する */
jobsRouter.get('/:id/pages/:pageNumber', async (req, res) => {
  try {
    const job = requireJob(req.params.id);
    const pageNumber = Number.parseInt(req.params.pageNumber, 10);
    if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > job.pagePngPaths.length) {
      res.status(404).json({ error: { code: 'page_not_found', message: '指定されたページは存在しません' } });
      return;
    }
    const rawPath = job.pagePngPaths[pageNumber - 1]!;
    const safePath = assertPathInsideBase(job.tempDir, path.relative(job.tempDir, rawPath));
    const contentType = safePath.endsWith('.jpg') || safePath.endsWith('.jpeg') ? 'image/jpeg' : 'image/png';
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'no-store');
    const buffer = await fs.readFile(safePath);
    res.send(buffer);
  } catch (err) {
    logger.warn('request_failed', { path: req.path, error: String(err) });
    const uf = toUserFacingError(err);
    res.status(uf.httpStatus).json({ error: { code: uf.code, message: uf.message } });
  }
});

/** GET /api/jobs/:id/pdf: PDFを取得する */
jobsRouter.get('/:id/pdf', async (req, res) => {
  try {
    const job = requireJob(req.params.id);
    if (!job.pdfPath) {
      res.status(409).json({ error: { code: 'pdf_not_ready', message: 'PDFはまだ生成されていません' } });
      return;
    }
    const safePath = assertPathInsideBase(job.tempDir, path.relative(job.tempDir, job.pdfPath));
    const fileName = buildOutputFileName(job.documentTitle ?? 'printfit-a4', 'a4', 'pdf');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', contentDispositionHeader(fileName));
    res.setHeader('Cache-Control', 'no-store');
    const buffer = await fs.readFile(safePath);
    res.send(buffer);
  } catch (err) {
    logger.error('get_pdf_failed', { jobId: req.params.id, error: String(err) });
    const uf = toUserFacingError(err);
    res.status(uf.httpStatus).json({ error: { code: uf.code, message: uf.message } });
  }
});

/** PATCH /api/jobs/:id/settings: 設定を更新する(再レンダリングは別途POST /rerenderで実行) */
jobsRouter.patch('/:id/settings', (req, res) => {
  try {
    const job = requireJob(req.params.id);
    const patch = UpdateSettingsRequestSchema.parse(req.body);

    if (patch.pageSettings) {
      job.pageSettings = PageSettingsSchema.parse({ ...job.pageSettings, ...patch.pageSettings });
    }
    if (patch.renderingSettings) {
      job.renderingSettings = RenderingSettingsSchema.parse({
        ...job.renderingSettings,
        ...patch.renderingSettings,
      });
    }
    if (patch.paginationRule) {
      job.paginationRule = PaginationRuleSchema.parse({ ...job.paginationRule, ...patch.paginationRule });
    }
    if (patch.hiddenElements) {
      job.hiddenElements = patch.hiddenElements;
    }
    if (patch.annotations) {
      job.annotations = patch.annotations;
    }
    job.updatedAt = new Date().toISOString();

    res.json({ job: toView(job) });
  } catch (err) {
    logger.warn('update_settings_failed', { error: String(err) });
    const uf = toUserFacingError(err);
    res.status(err instanceof Error && err.name === 'ZodError' ? 400 : uf.httpStatus).json({
      error: { code: uf.code, message: err instanceof Error && err.name === 'ZodError' ? '設定内容が正しくありません' : uf.message },
    });
  }
});

/** POST /api/jobs/:id/rerender: 現在の設定で再レンダリングする */
jobsRouter.post('/:id/rerender', (req, res) => {
  try {
    const job = requireJob(req.params.id);
    void runJob(job.id);
    res.status(202).json({ job: toView(job) });
  } catch (err) {
    logger.warn('request_failed', { path: req.path, error: String(err) });
    const uf = toUserFacingError(err);
    res.status(uf.httpStatus).json({ error: { code: uf.code, message: uf.message } });
  }
});

/** DELETE /api/jobs/:id: ジョブと一時ファイルを削除する */
jobsRouter.delete('/:id', async (req, res) => {
  try {
    const deleted = await deleteJob(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: { code: 'job_not_found', message: '指定されたジョブが見つかりません' } });
      return;
    }
    res.status(204).send();
  } catch (err) {
    logger.warn('request_failed', { path: req.path, error: String(err) });
    const uf = toUserFacingError(err);
    res.status(uf.httpStatus).json({ error: { code: uf.code, message: uf.message } });
  }
});
