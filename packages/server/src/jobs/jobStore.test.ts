import { describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import {
  addWarning,
  createJob,
  deleteJob,
  jobCount,
  requireJob,
  setStatus,
  sweepExpiredJobs,
  toView,
} from './jobStore.js';

describe('jobStore', () => {
  it('createJobはqueued状態のジョブを作成し、一時ディレクトリを作成する', async () => {
    const job = await createJob({ source: { type: 'html', html: '<p>hi</p>' } });
    expect(job.status).toBe('queued');
    const stat = await fs.stat(job.tempDir);
    expect(stat.isDirectory()).toBe(true);
    await deleteJob(job.id);
  });

  it('requireJobは存在しないジョブに対して例外を投げる', () => {
    expect(() => requireJob('nonexistent-id')).toThrow();
  });

  it('setStatusで状態が更新される', async () => {
    const job = await createJob({ source: { type: 'html', html: '<p>hi</p>' } });
    setStatus(job.id, 'loading');
    expect(requireJob(job.id).status).toBe('loading');
    await deleteJob(job.id);
  });

  it('addWarningで警告が追加される', async () => {
    const job = await createJob({ source: { type: 'html', html: '<p>hi</p>' } });
    addWarning(job.id, { severity: 'warning', code: 'test', message: 'テスト警告' });
    expect(requireJob(job.id).warnings).toHaveLength(1);
    await deleteJob(job.id);
  });

  it('deleteJobは一時ディレクトリも削除する', async () => {
    const job = await createJob({ source: { type: 'html', html: '<p>hi</p>' } });
    const tempDir = job.tempDir;
    await deleteJob(job.id);
    await expect(fs.stat(tempDir)).rejects.toThrow();
    expect(() => requireJob(job.id)).toThrow();
  });

  it('sweepExpiredJobsは期限切れジョブのみ削除する', async () => {
    const job = await createJob({ source: { type: 'html', html: '<p>hi</p>' } });
    requireJob(job.id).expiresAt = new Date(Date.now() - 1000).toISOString();
    const before = jobCount();
    const removed = await sweepExpiredJobs();
    expect(removed).toBeGreaterThanOrEqual(1);
    expect(jobCount()).toBeLessThan(before);
  });

  it('toViewは内部専用フィールド(tempDir等)を含まない', async () => {
    const job = await createJob({ source: { type: 'html', html: '<p>hi</p>' } });
    const view = toView(job) as unknown as Record<string, unknown>;
    expect(view.tempDir).toBeUndefined();
    expect(view.pagePngPaths).toBeUndefined();
    await deleteJob(job.id);
  });
});
