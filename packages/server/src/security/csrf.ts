import type { NextFunction, Request, RequestHandler, Response } from 'express';

/**
 * CSRF/クロスオリジン悪用対策。
 * このアプリはログイン機構を持たないが、状態変更API(ジョブ作成・設定変更・削除)は
 * 「利用者のブラウザを踏み台に外部Webサイトを取得させる」操作そのものであるため、
 * 他オリジンのWebページから無断でこのローカルAPIを叩かれること自体がSSRFの踏み台化に繋がる。
 * そのため、状態変更系メソッドについては Origin / Referer ヘッダーが許可オリジンと一致することを
 * 必須とする(いわゆるOrigin検証によるCSRF対策)。
 */
export function csrfOriginCheck(allowedOrigins: string[]): RequestHandler {
  const allowed = new Set(allowedOrigins);
  const unsafeMethods = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);

  return (req: Request, res: Response, next: NextFunction) => {
    if (!unsafeMethods.has(req.method)) {
      next();
      return;
    }

    const origin = req.headers.origin;
    const referer = req.headers.referer;

    let candidate: string | undefined = origin;
    if (!candidate && referer) {
      try {
        candidate = new URL(referer).origin;
      } catch {
        candidate = undefined;
      }
    }

    if (!candidate || !allowed.has(candidate)) {
      res.status(403).json({
        error: {
          code: 'csrf_origin_mismatch',
          message: '許可されていない送信元からのリクエストです。アプリ画面から操作してください。',
        },
      });
      return;
    }

    next();
  };
}
