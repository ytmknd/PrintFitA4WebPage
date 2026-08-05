import { expect, test, type Page } from '@playwright/test';

const FIXTURE_URL = 'http://localhost:5000/01-long-article.html';

async function loadFixtureAndWait(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByLabel('読み込むページのURL').fill(FIXTURE_URL);
  await page.getByRole('button', { name: '読み込み' }).click();
  await expect(page.getByRole('img', { name: /ページ目のA4プレビュー/ }).first()).toBeVisible({
    timeout: 60000,
  });
}

/** 再レンダリング完了(全ページ画像が表示された状態)まで待つ */
async function waitForRenderSettled(page: Page): Promise<void> {
  await expect(page.getByText('ページ生成されました')).toBeVisible({ timeout: 60000 });
}

/** 先頭の分割ハンドルが公開している現在値(元ページのCSSピクセル) */
async function firstHandleValue(page: Page): Promise<number> {
  const raw = await page.getByRole('slider', { name: /分割位置/ }).first().getAttribute('aria-valuenow');
  return Number(raw);
}

/**
 * 分割位置の反映を待つためのポーリング。
 * マウス操作では、ボタンを離した時点でプレビュー上の一時表示(調整中の値)が消え、
 * 実際の値は再レンダリング完了後に反映される。状態表示のテキストだけを待つと
 * 更新前の値を読んでしまうため、値そのものをポーリングして確認する。
 */
function pollHandleValue(page: Page) {
  return expect.poll(() => firstHandleValue(page), { timeout: 60000 });
}

test.describe('分割位置のドラッグ調整UI', () => {
  test('見たまま優先モードで分割線ハンドルが表示され、操作方法が案内される', async ({ page }) => {
    await loadFixtureAndWait(page);
    await waitForRenderSettled(page);

    await expect(page.getByText('青い分割線をドラッグすると改ページ位置を調整できます')).toBeVisible();

    const handles = page.getByRole('slider', { name: /分割位置/ });
    // 最終ページの後ろには分割位置が無いので、ハンドル数はページ数-1になる
    const pageCount = await page.getByRole('img', { name: /ページ目のA4プレビュー/ }).count();
    expect(pageCount).toBeGreaterThan(1);
    await expect(handles).toHaveCount(pageCount - 1);
  });

  test('キーボード操作で分割位置を上へ移動でき、再レンダリングに反映される', async ({ page }) => {
    await loadFixtureAndWait(page);
    await waitForRenderSettled(page);

    const handle = page.getByRole('slider', { name: /分割位置/ }).first();
    const before = await firstHandleValue(page);
    expect(Number.isFinite(before)).toBe(true);

    await handle.focus();
    // 100px単位で3回上へ移動する(確定は500msのデバウンス後)
    for (let i = 0; i < 3; i += 1) await handle.press('PageUp');

    await pollHandleValue(page).toBeLessThan(before);
    // 「自動の分割位置に戻す」ボタンが現れる
    await expect(page.getByRole('button', { name: '自動の分割位置に戻す' })).toBeVisible();
  });

  test('分割位置は1ページの印刷可能領域を超えない範囲に制限される', async ({ page }) => {
    await loadFixtureAndWait(page);
    await waitForRenderSettled(page);

    const handle = page.getByRole('slider', { name: /分割位置/ }).first();
    const min = Number(await handle.getAttribute('aria-valuemin'));
    const max = Number(await handle.getAttribute('aria-valuemax'));
    const now = Number(await handle.getAttribute('aria-valuenow'));

    expect(min).toBeLessThan(max);
    expect(now).toBeGreaterThanOrEqual(min);
    expect(now).toBeLessThanOrEqual(max);

    // Endキーで下端まで動かしても上限を超えない
    await handle.focus();
    await handle.press('End');
    await pollHandleValue(page).toBeLessThanOrEqual(max + 1);
  });

  test('マウスドラッグで分割位置を変更できる', async ({ page }) => {
    await loadFixtureAndWait(page);
    await waitForRenderSettled(page);

    const handle = page.getByRole('slider', { name: /分割位置/ }).first();
    const before = await firstHandleValue(page);
    const box = await handle.boundingBox();
    expect(box).not.toBeNull();

    // ハンドルを上方向へ60pxドラッグする
    const cx = box!.x + box!.width / 2;
    const cy = box!.y + box!.height / 2;
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx, cy - 60, { steps: 10 });
    await page.mouse.up();

    await pollHandleValue(page).toBeLessThan(before);
  });

  test('「自動の分割位置に戻す」で元の自動計算結果へ復帰する', async ({ page }) => {
    await loadFixtureAndWait(page);
    await waitForRenderSettled(page);

    const handle = page.getByRole('slider', { name: /分割位置/ }).first();
    const original = await firstHandleValue(page);

    await handle.focus();
    await handle.press('PageUp');
    await pollHandleValue(page).toBeLessThan(original);

    await page.getByRole('button', { name: '自動の分割位置に戻す' }).click();
    await pollHandleValue(page).toBe(original);

    await expect(page.getByRole('button', { name: '自動の分割位置に戻す' })).toBeHidden();
  });

  test('テキスト保持モードでは分割線ハンドルを表示しない', async ({ page }) => {
    await loadFixtureAndWait(page);
    await waitForRenderSettled(page);

    await page.getByRole('radio', { name: /テキスト保持モード/ }).check();
    await page.getByRole('button', { name: '適用して再生成' }).click();
    await waitForRenderSettled(page);

    await expect(page.getByRole('slider', { name: /分割位置/ })).toHaveCount(0);
  });
});
