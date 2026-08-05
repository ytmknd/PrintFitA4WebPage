import { createApp } from './app.js';
import { config } from './config.js';
import { logger } from './utils/logger.js';
import { purgeAllTempDirs } from './jobs/tempFiles.js';
import { sweepExpiredJobs } from './jobs/jobStore.js';
import { closeBrowser } from './render/browserPool.js';
import { JOB_SWEEP_INTERVAL_MS } from '@printfit/shared';

async function main(): Promise<void> {
  await purgeAllTempDirs();

  const app = createApp();
  const server = app.listen(config.port, () => {
    logger.info('server_started', { port: config.port, tempRootDir: config.tempRootDir });
    // eslint-disable-next-line no-console
    console.log(`PrintFit A4 WebPage サーバーが起動しました: http://localhost:${config.port}`);
    // eslint-disable-next-line no-console
    console.log('この処理はすべてローカルPC上で実行されます。');
  });

  const sweepTimer = setInterval(() => {
    sweepExpiredJobs().catch((err) => logger.warn('sweep_failed', { error: String(err) }));
  }, JOB_SWEEP_INTERVAL_MS);

  let shuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info('shutting_down', { signal });
    clearInterval(sweepTimer);
    server.close();
    await closeBrowser();
    await purgeAllTempDirs();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('uncaughtException', (err) => {
    logger.error('uncaught_exception', { error: String(err) });
  });
}

main().catch((err) => {
  logger.error('fatal_startup_error', { error: String(err) });
  process.exit(1);
});
