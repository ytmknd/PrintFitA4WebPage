import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.js';
import { assertPathInsideBase } from '../utils/filename.js';
import { logger } from '../utils/logger.js';

/**
 * 一時ファイル管理。すべてのジョブの成果物は
 * `${tempRootDir}/<jobId>/` 配下に保存され、ジョブ削除時またはTTL経過時に削除される。
 * 明示的な保存操作(PDF/PNGダウンロード)をしない限り永続化されない(§4, §9)。
 */

export async function ensureTempRoot(): Promise<void> {
  await fs.mkdir(config.tempRootDir, { recursive: true });
}

export async function createJobTempDir(jobId: string): Promise<string> {
  const dir = path.join(config.tempRootDir, jobId);
  await fs.mkdir(dir, { recursive: true });
  return dir;
}

export async function removeJobTempDir(tempDir: string): Promise<void> {
  try {
    await fs.rm(tempDir, { recursive: true, force: true });
  } catch (err) {
    logger.warn('temp_dir_cleanup_failed', { tempDir, error: String(err) });
  }
}

/** ジョブ内の相対パスを安全に解決する(パストラバーサル対策) */
export function resolveJobFilePath(tempDir: string, relativePath: string): string {
  return assertPathInsideBase(tempDir, relativePath);
}

/** 起動時に前回異常終了で残った一時ディレクトリを掃除する(存在すれば全削除) */
export async function purgeAllTempDirs(): Promise<void> {
  try {
    await fs.rm(config.tempRootDir, { recursive: true, force: true });
  } catch {
    // 存在しない場合は無視
  }
  await ensureTempRoot();
}
