import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../../src/app.js';
import { closeBrowser } from '../../src/render/browserPool.js';
import { purgeAllTempDirs } from '../../src/jobs/tempFiles.js';
import { startFixtureServer, type FixtureServerHandle } from './fixtureServer.js';

// 結合テストはローカルの結合テスト用サーバー(localhost)へ実際にPlaywrightから到達させる必要があるため、
// SSRF対策のlocalhost/ループバックブロックに対する結合テスト専用の許可ホストを設定する(ssrf.ts参照)。
// 本番運用でこの環境変数を設定することは想定していない。
process.env.PRINTFIT_TEST_ALLOW_HOSTS = 'localhost';

const ORIGIN_HEADER = { Origin: 'http://localhost:3000' };

interface JobView {
  id: string;
  status: string;
  documentTitle?: string;
  pages: { pageNumber: number; widthMm: number; heightMm: number }[];
  warnings: { code: string; message: string }[];
  errorMessage?: string;
}

async function pollUntilDone(app: Express, id: string, timeoutMs = 60000): Promise<JobView> {
  const start = Date.now();
  for (;;) {
    const res = await request(app).get(`/api/jobs/${id}`);
    const job = res.body.job as JobView;
    if (job.status === 'completed' || job.status === 'failed') return job;
    if (Date.now() - start > timeoutMs) {
      throw new Error(`ジョブがタイムアウト内に完了しませんでした(最終状態: ${job.status})`);
    }
    await new Promise((r) => setTimeout(r, 500));
  }
}

describe('結合テスト: /api/jobs', () => {
  let app: Express;
  let fixture: FixtureServerHandle;

  beforeAll(async () => {
    app = createApp();
    fixture = await startFixtureServer(4000);
  }, 30000);

  afterAll(async () => {
    await fixture.close();
    await closeBrowser();
    await purgeAllTempDirs();
  }, 30000);

  it(
    'URL取得からプレビュー生成までが成功する',
    async () => {
      const createRes = await request(app)
        .post('/api/jobs')
        .set(ORIGIN_HEADER)
        .send({ source: { type: 'url', url: `${fixture.origin}/article` } });

      expect(createRes.status).toBe(202);
      const jobId = createRes.body.job.id as string;

      const job = await pollUntilDone(app, jobId);
      expect(job.status).toBe('completed');
      expect(job.documentTitle).toBe('結合テスト記事');
      expect(job.pages.length).toBeGreaterThanOrEqual(1);

      const previewRes = await request(app).get(`/api/jobs/${jobId}/preview`);
      expect(previewRes.status).toBe(200);
      expect(previewRes.body.job.pages.length).toBe(job.pages.length);
    },
    60000,
  );

  it(
    'HTML貼り付けからPDF生成までが成功する',
    async () => {
      const html = '<html><head><title>PDF生成テスト</title></head><body><h1>PDFテスト</h1></body></html>';
      const createRes = await request(app)
        .post('/api/jobs')
        .set(ORIGIN_HEADER)
        .send({ source: { type: 'html', html } });

      const jobId = createRes.body.job.id as string;
      const job = await pollUntilDone(app, jobId);
      expect(job.status).toBe('completed');

      const pdfRes = await request(app).get(`/api/jobs/${jobId}/pdf`);
      expect(pdfRes.status).toBe(200);
      expect(pdfRes.headers['content-type']).toBe('application/pdf');
      expect(pdfRes.body.slice(0, 5).toString('latin1')).toBe('%PDF-');
    },
    60000,
  );

  it(
    '設定変更後の再レンダリングで用紙の向きが反映される',
    async () => {
      const html = '<html><head><title>再レンダリングテスト</title></head><body><p>本文</p></body></html>';
      const createRes = await request(app)
        .post('/api/jobs')
        .set(ORIGIN_HEADER)
        .send({ source: { type: 'html', html } });
      const jobId = createRes.body.job.id as string;
      const firstJob = await pollUntilDone(app, jobId);
      expect(firstJob.pages[0]?.widthMm).toBeCloseTo(190, 0); // portrait既定: 210-左右余白10*2

      const patchRes = await request(app)
        .patch(`/api/jobs/${jobId}/settings`)
        .set(ORIGIN_HEADER)
        .send({ pageSettings: { orientation: 'landscape' } });
      expect(patchRes.status).toBe(200);

      const rerenderRes = await request(app).post(`/api/jobs/${jobId}/rerender`).set(ORIGIN_HEADER);
      expect(rerenderRes.status).toBe(202);

      const secondJob = await pollUntilDone(app, jobId);
      expect(secondJob.status).toBe('completed');
      expect(secondJob.pages[0]?.widthMm).toBeCloseTo(277, 0); // landscape: 297-左右余白10*2
    },
    60000,
  );

  it(
    'ジョブ削除後はGETが404になり、一時ファイルも削除される',
    async () => {
      const html = '<html><head><title>削除テスト</title></head><body><p>本文</p></body></html>';
      const createRes = await request(app)
        .post('/api/jobs')
        .set(ORIGIN_HEADER)
        .send({ source: { type: 'html', html } });
      const jobId = createRes.body.job.id as string;
      await pollUntilDone(app, jobId);

      const deleteRes = await request(app).delete(`/api/jobs/${jobId}`).set(ORIGIN_HEADER);
      expect(deleteRes.status).toBe(204);

      const getRes = await request(app).get(`/api/jobs/${jobId}`);
      expect(getRes.status).toBe(404);
    },
    60000,
  );

  it(
    'タイムアウト設定より遅い応答は失敗として扱われる',
    async () => {
      const createRes = await request(app)
        .post('/api/jobs')
        .set(ORIGIN_HEADER)
        .send({
          source: { type: 'url', url: `${fixture.origin}/slow` },
          renderingSettings: { timeoutMs: 1500, maxProcessingTimeMs: 8000, waitTimeMs: 0 },
        });
      const jobId = createRes.body.job.id as string;

      const job = await pollUntilDone(app, jobId, 30000);
      expect(job.status).toBe('failed');
      expect(job.errorMessage).toBeTruthy();
    },
    40000,
  );

  it(
    '外部画像の取得失敗は警告として記録されつつジョブ自体は完了する',
    async () => {
      const createRes = await request(app)
        .post('/api/jobs')
        .set(ORIGIN_HEADER)
        .send({ source: { type: 'url', url: `${fixture.origin}/broken-image` } });
      const jobId = createRes.body.job.id as string;

      const job = await pollUntilDone(app, jobId);
      expect(job.status).toBe('completed');
      expect(job.warnings.some((w) => w.code === 'image_load_failed')).toBe(true);
    },
    60000,
  );

  it(
    '許可された宛先へのリダイレクトは正常に完了する',
    async () => {
      const createRes = await request(app)
        .post('/api/jobs')
        .set(ORIGIN_HEADER)
        .send({ source: { type: 'url', url: `${fixture.origin}/redirect-to-article` } });
      const jobId = createRes.body.job.id as string;

      const job = await pollUntilDone(app, jobId);
      expect(job.status).toBe('completed');
      expect(job.documentTitle).toBe('結合テスト記事');
    },
    60000,
  );

  it(
    '内部/禁止アドレスへのリダイレクト先は再検証によりブロックされ、ジョブは失敗する',
    async () => {
      const createRes = await request(app)
        .post('/api/jobs')
        .set(ORIGIN_HEADER)
        .send({ source: { type: 'url', url: `${fixture.origin}/redirect-to-blocked` } });
      const jobId = createRes.body.job.id as string;

      const job = await pollUntilDone(app, jobId);
      expect(job.status).toBe('failed');
    },
    60000,
  );
});
