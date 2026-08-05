import helmet from 'helmet';
import type { RequestHandler } from 'express';

/**
 * アプリ本体(操作UI)向けのセキュリティヘッダー。
 * 取得対象サイトのスクリプトは常にPlaywrightのサンドボックス化されたブラウザコンテキスト内でのみ
 * 実行され、アプリ本体のオリジン・DOMとは分離される(iframe sandbox / 別ドキュメント化)。
 */
export function securityHeaders(): RequestHandler {
  return helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'blob:'],
        fontSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        frameSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
      },
    },
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: 'same-site' },
  });
}
