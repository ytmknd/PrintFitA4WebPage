import type { Browser } from 'playwright';
import { getBrowser } from '../render/browserPool.js';
import { renderWysiwygMode } from '../render/wysiwygMode.js';
import { renderTextPreserveMode } from '../render/textPreserveMode.js';
import { addLog, clearWarnings, requireJob, setStatus } from './jobStore.js';
import { logger } from '../utils/logger.js';
import { Semaphore } from './concurrency.js';
import { config } from '../config.js';
import { toUserFacingError, ProcessingTimeoutError } from '../utils/errors.js';
import type { JobRecord } from './types.js';

const semaphore = new Semaphore(config.concurrency);

export function getRenderSemaphore(): Semaphore {
  return semaphore;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout;
  const timeout = new Promise<T>((_, reject) => {
    timer = setTimeout(() => reject(new ProcessingTimeoutError()), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function runRenderPipeline(job: JobRecord, browser: Browser): Promise<void> {
  setStatus(job.id, 'rendering');
  if (job.renderingSettings.outputMode === 'wysiwyg') {
    await renderWysiwygMode(job, browser);
  } else {
    setStatus(job.id, 'paginating');
    await renderTextPreserveMode(job, browser);
  }
}

/** §13 ジョブの状態機械: queued -> loading -> rendering -> paginating -> completed/failed */
export async function runJob(jobId: string): Promise<void> {
  addLog(jobId, 'info', `キューで待機中です (同時実行上限: ${semaphore.limit})`);
  const release = await semaphore.acquire();
  try {
    const job = requireJob(jobId);
    clearWarnings(jobId);
    setStatus(jobId, 'loading');

    const browser = await getBrowser();
    await withTimeout(runRenderPipeline(job, browser), job.renderingSettings.maxProcessingTimeMs);

    setStatus(jobId, 'completed');
  } catch (err) {
    try {
      const job = requireJob(jobId);
      const userFacing = toUserFacingError(err);
      job.errorCode = userFacing.code;
      job.errorMessage = userFacing.message;
      const cause = err instanceof Error ? err.cause : undefined;
      logger.error('job_failed', {
        jobId,
        code: userFacing.code,
        error: String(err),
        cause: cause ? String(cause) : undefined,
      });
      setStatus(jobId, 'failed');
    } catch {
      logger.warn('job_failed_after_deletion', { jobId });
    }
  } finally {
    release();
  }
}
