import { describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createJobTempDir, removeJobTempDir, resolveJobFilePath } from './tempFiles.js';

describe('tempFiles', () => {
  it('createJobTempDirはジョブごとに一時ディレクトリを作成する', async () => {
    const dir = await createJobTempDir('test-job-1');
    const stat = await fs.stat(dir);
    expect(stat.isDirectory()).toBe(true);
    await removeJobTempDir(dir);
  });

  it('removeJobTempDirはディレクトリとその中身を削除する', async () => {
    const dir = await createJobTempDir('test-job-2');
    await fs.writeFile(path.join(dir, 'output.pdf'), 'dummy');
    await removeJobTempDir(dir);
    await expect(fs.stat(dir)).rejects.toThrow();
  });

  it('removeJobTempDirは存在しないディレクトリでも例外を投げない', async () => {
    await expect(removeJobTempDir(path.join(os.tmpdir(), 'printfit-a4-does-not-exist'))).resolves.toBeUndefined();
  });

  it('resolveJobFilePathはbaseDir配下のパスのみ許可する(パストラバーサル対策)', async () => {
    const dir = await createJobTempDir('test-job-3');
    expect(() => resolveJobFilePath(dir, 'page-1.png')).not.toThrow();
    expect(() => resolveJobFilePath(dir, '../../secret.txt')).toThrow();
    await removeJobTempDir(dir);
  });
});
