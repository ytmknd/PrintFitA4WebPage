import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { securityHeaders } from './security/headers.js';
import { csrfOriginCheck } from './security/csrf.js';
import { jobsRouter } from './routes/jobs.js';
import { logger, redactHeaders } from './utils/logger.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientDistDir = path.resolve(__dirname, '../../client/dist');

export function createApp(): express.Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(securityHeaders());
  app.use(express.json({ limit: '20mb' }));
  app.use(csrfOriginCheck(config.allowedOrigins));

  app.use((req: Request, _res: Response, next: NextFunction) => {
    logger.debug('http_request', {
      method: req.method,
      path: req.path,
      headers: redactHeaders(req.headers as Record<string, unknown>),
    });
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', localOnly: true, telemetryEnabled: config.telemetryEnabled });
  });

  app.use('/api/jobs', jobsRouter);

  app.use(express.static(clientDistDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) {
      next();
      return;
    }
    res.sendFile(path.join(clientDistDir, 'index.html'), (err) => {
      if (err) next();
    });
  });

  app.use((req: Request, res: Response) => {
    res.status(404).json({ error: { code: 'not_found', message: '指定されたリソースが見つかりません' } });
  });

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    logger.error('unhandled_error', { error: String(err) });
    res.status(500).json({ error: { code: 'internal_error', message: '予期しないエラーが発生しました' } });
  });

  return app;
}
