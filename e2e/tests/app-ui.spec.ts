import { expect, test } from '@playwright/test';

test.describe('アプリ画面の基本操作', () => {
  test('トップページが表示され、日本語UIのタイトルが確認できる', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle(/PrintFit A4 WebPage/);
    await expect(page.getByText('PrintFit A4 WebPage')).toBeVisible();
  });

  test('HTML直接貼り付けからA4プレビューが生成される', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'HTML入力' }).click();

    const textarea = page.getByLabel('HTMLソース');
    await textarea.fill(
      '<html><head><title>UIテスト記事</title></head><body><h1>UIテストの見出し</h1><p>本文です。</p></body></html>',
    );
    await page.getByRole('button', { name: '読み込む' }).click();

    await expect(page.getByRole('img', { name: /ページ目のA4プレビュー/ }).first()).toBeVisible({
      timeout: 60000,
    });
  });
});
