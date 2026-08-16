import crypto from 'node:crypto';
import {
  PageSettingsSchema,
  PaginationRuleSchema,
  RenderingSettingsSchema,
  type CreateJobRequest,
  type PrintJobView,
  type ProcessingLog,
  type Warning,
} from '@printfit/shared';
import { config } from '../config.js';
import { logger } from '../utils/logger.js';
import { createJobTempDir, removeJobTempDir } from './tempFiles.js';
import { JobNotFoundError, type JobRecord } from './types.js';

const jobs = new Map<string, JobRecord>();

export async function createJob(request: CreateJobRequest): Promise<JobRecord> {
  const id = crypto.randomUUID();
  const now = new Date();
  const tempDir = await createJobTempDir(id);

  const record: JobRecord = {
    id,
    status: 'queued',
    source: request.source,
    pageSettings: PageSettingsSchema.parse(request.pageSettings ?? {}),
    renderingSettings: RenderingSettingsSchema.parse(request.renderingSettings ?? {}),
    paginationRule: PaginationRuleSchema.parse(request.paginationRule ?? {}),
    hiddenElements: [],
    annotations: [],
    warnings: [],
    logs: [],
    pages: [],
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + config.jobTtlMs).toISOString(),
    tempDir,
    pagePngPaths: [],
  };

  jobs.set(id, record);
  logger.info('job_created', { jobId: id, sourceType: request.source.type });
  return record;
}

export function getJob(id: string): JobRecord | undefined {
  return jobs.get(id);
}

export function requireJob(id: string): JobRecord {
  const job = jobs.get(id);
  if (!job) throw new JobNotFoundError(id);
  return job;
}

export function setStatus(id: string, status: JobRecord['status']): void {
  const job = requireJob(id);
  job.status = status;
  job.updatedAt = new Date().toISOString();
  addLog(id, 'info', `状態が変化しました: ${status}`);
}

export function touchExpiry(id: string): void {
  const job = jobs.get(id);
  if (!job) return;
  job.expiresAt = new Date(Date.now() + config.jobTtlMs).toISOString();
}

export function addLog(id: string, level: ProcessingLog['level'], message: string): void {
  const job = jobs.get(id);
  if (!job) return;
  const entry: ProcessingLog = {
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    level,
    message,
  };
  job.logs.push(entry);
  if (job.logs.length > 500) job.logs.shift();
}

export function addWarning(id: string, warning: Omit<Warning, 'id'>): void {
  const job = jobs.get(id);
  if (!job) return;
  job.warnings.push({ id: crypto.randomUUID(), ...warning });
}

export function clearWarnings(id: string): void {
  const job = jobs.get(id);
  if (!job) return;
  job.warnings = [];
}

export async function deleteJob(id: string): Promise<boolean> {
  const job = jobs.get(id);
  if (!job) return false;
  jobs.delete(id);
  await removeJobTempDir(job.tempDir);
  logger.info('job_deleted', { jobId: id });
  return true;
}

export async function sweepExpiredJobs(): Promise<number> {
  const now = Date.now();
  let count = 0;
  for (const job of Array.from(jobs.values())) {
    if (new Date(job.expiresAt).getTime() < now) {
      await deleteJob(job.id);
      count += 1;
    }
  }
  return count;
}

export function jobCount(): number {
  return jobs.size;
}

export function toView(job: JobRecord): PrintJobView {
  return {
    id: job.id,
    status: job.status,
    source: job.source,
    pageSettings: job.pageSettings,
    renderingSettings: job.renderingSettings,
    paginationRule: job.paginationRule,
    hiddenElements: job.hiddenElements,
    annotations: job.annotations,
    warnings: job.warnings,
    logs: job.logs,
    pages: job.pages,
    layout: job.layout,
    documentTitle: job.documentTitle,
    fetchedAt: job.fetchedAt,
    sourceUrl: job.sourceUrl,
    errorMessage: job.errorMessage,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
    expiresAt: job.expiresAt,
  };
}
