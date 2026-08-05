import http, { type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

/**
 * 結合テスト用のローカルHTTPサーバー。
 * SSRFガードの許可ポート一覧(§8)に含まれる4000番で待受け、実際にPlaywright(Chromium)から
 * 到達させることでURL取得〜レンダリングの結合テストを行う。
 */
export interface FixtureServerHandle {
  origin: string;
  close: () => Promise<void>;
}

const ARTICLE_HTML = `<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><title>結合テスト記事</title></head>
<body><h1>結合テスト用の記事</h1><p>これは結合テスト用のシンプルな記事ページです。</p></body></html>`;

const BROKEN_IMAGE_HTML = `<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><title>壊れた画像</title></head>
<body><h1>画像読み込み失敗テスト</h1><img src="/does-not-exist.png" alt="missing" /></body></html>`;

export function startFixtureServer(port = 4000): Promise<FixtureServerHandle> {
  return new Promise((resolve, reject) => {
    const server: Server = http.createServer((req, res) => {
      const url = req.url ?? '/';

      if (url === '/article') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(ARTICLE_HTML);
        return;
      }
      if (url === '/broken-image') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(BROKEN_IMAGE_HTML);
        return;
      }
      if (url === '/redirect-to-article') {
        res.writeHead(302, { Location: `http://localhost:${port}/article` });
        res.end();
        return;
      }
      if (url === '/redirect-to-blocked') {
        res.writeHead(302, { Location: 'http://169.254.169.254/latest/meta-data/' });
        res.end();
        return;
      }
      if (url === '/slow') {
        setTimeout(() => {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(ARTICLE_HTML);
        }, 8000);
        return;
      }

      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('not found');
    });

    server.on('error', reject);
    server.listen(port, '127.0.0.1', () => {
      const address = server.address() as AddressInfo;
      resolve({
        origin: `http://localhost:${address.port}`,
        close: () => new Promise((res) => server.close(() => res())),
      });
    });
  });
}
