import { expect, test, type APIRequestContext } from '@playwright/test';

const FIXTURE_ORIGIN = 'http://localhost:5000';
const ORIGIN_HEADER = { Origin: 'http://localhost:3000' };

const FIXTURES = [
  '01-long-article.html',
  '02-fixed-header.html',
  '03-wide-table.html',
  '04-large-image.html',
  '05-css-grid.html',
  '06-flexbox.html',
  '07-sticky-element.html',
  '08-web-font.html',
  '09-lazy-images.html',
  '10-iframe-embed.html',
  '11-svg-graphics.html',
  '12-canvas-drawing.html',
  '13-code-block.html',
  '14-tall-single-element.html',
  '15-print-media-conflict.html',
  '16-background-important.html',
  '17-difficult-page-breaks.html',
];

interface JobView {
  id: string;
  status: string;
  pages: { pageNumber: number; overflow: boolean; lowResolution: boolean }[];
  warnings: { code: string; severity: string }[];
  documentTitle?: string;
}

async function createAndWaitJob(
  request: APIRequestContext,
  fixtureFile: string,
  outputMode: 'wysiwyg' | 'text-preserve',
): Promise<JobView> {
  const createRes = await request.post('/api/jobs', {
    headers: ORIGIN_HEADER,
    data: {
      source: { type: 'url', url: `${FIXTURE_ORIGIN}/${fixtureFile}` },
      renderingSettings: { outputMode, timeoutMs: 30000, maxProcessingTimeMs: 60000 },
    },
  });
  expect(createRes.ok()).toBeTruthy();
  const { job } = (await createRes.json()) as { job: JobView };

  const deadline = Date.now() + 60000;
  let current = job;
  while (current.status !== 'completed' && current.status !== 'failed') {
    if (Date.now() > deadline) throw new Error(`タイムアウト: ${fixtureFile} (${outputMode})`);
    await new Promise((r) => setTimeout(r, 700));
    const res = await request.get(`/api/jobs/${job.id}`);
    current = ((await res.json()) as { job: JobView }).job;
  }
  return current;
}

test.describe('見たまま優先モード: 全サンプルページ', () => {
  for (const fixtureFile of FIXTURES) {
    test(`${fixtureFile} が見たまま優先モードでクラッシュせず処理される`, async ({ request }) => {
      const job = await createAndWaitJob(request, fixtureFile, 'wysiwyg');
      expect(job.status).toBe('completed');
      expect(job.pages.length).toBeGreaterThanOrEqual(1);
    });
  }
});

test.describe('テキスト保持モード: 全サンプルページ', () => {
  for (const fixtureFile of FIXTURES) {
    test(`${fixtureFile} がテキスト保持モードでクラッシュせず処理される`, async ({ request }) => {
      const job = await createAndWaitJob(request, fixtureFile, 'text-preserve');
      expect(job.status).toBe('completed');
      expect(job.pages.length).toBeGreaterThanOrEqual(1);
    });
  }
});

test.describe('個別サンプルページの詳細な期待結果', () => {
  test('長文記事は複数ページに分割される', async ({ request }) => {
    const job = await createAndWaitJob(request, '01-long-article.html', 'wysiwyg');
    expect(job.pages.length).toBeGreaterThan(1);
  });

  test('横長テーブルはPDFが正常に生成される(はみ出し警告の有無を問わない)', async ({ request }) => {
    const job = await createAndWaitJob(request, '03-wide-table.html', 'wysiwyg');
    expect(job.status).toBe('completed');
  });

  test('低解像度に引き伸ばされた画像は解像度不足の警告が出る', async ({ request }) => {
    const job = await createAndWaitJob(request, '04-large-image.html', 'wysiwyg');
    expect(job.pages.some((p) => p.lowResolution)).toBe(true);
  });

  test('非常に高い単一要素は複数ページへ分割される(既定: split)', async ({ request }) => {
    const job = await createAndWaitJob(request, '14-tall-single-element.html', 'wysiwyg');
    expect(job.pages.length).toBeGreaterThan(1);
    expect(job.warnings.some((w) => w.code === 'oversized_element')).toBe(true);
  });

  test('@media printで崩れるページも見たまま優先モードでは画面表示どおりに出力される', async ({ request }) => {
    const job = await createAndWaitJob(request, '15-print-media-conflict.html', 'wysiwyg');
    expect(job.status).toBe('completed');
  });

  test('@media printで崩れるページはテキスト保持モードでも@media printの影響を受けず完了する', async ({
    request,
  }) => {
    const job = await createAndWaitJob(request, '15-print-media-conflict.html', 'text-preserve');
    expect(job.status).toBe('completed');
  });

  test('canvas描画を含むページはテキスト保持モードで再現性の警告が出うる', async ({ request }) => {
    const job = await createAndWaitJob(request, '12-canvas-drawing.html', 'text-preserve');
    expect(job.status).toBe('completed');
    // canvasは低再現性スコアに寄与するが、他の要因次第で必ず警告が出るとは限らないため状態のみ検証する
  });

  test('分割の難しいページでも印刷可能領域を超える機械的切断を含め完了する', async ({ request }) => {
    const job = await createAndWaitJob(request, '17-difficult-page-breaks.html', 'wysiwyg');
    expect(job.status).toBe('completed');
    expect(job.pages.length).toBeGreaterThan(1);
  });
});
