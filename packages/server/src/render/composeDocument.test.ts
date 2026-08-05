import { describe, expect, it } from 'vitest';
import { PageSettingsSchema, type PageSettings } from '@printfit/shared';
import { buildA4WrapperHtml, computeContentAreaLayout } from './composeDocument.js';

const MARGINS = { top: 10, right: 10, bottom: 10, left: 10 };

function settings(overrides: Partial<PageSettings> = {}): PageSettings {
  return PageSettingsSchema.parse(overrides);
}

describe('ヘッダー・フッターの既定値', () => {
  it('既定ではヘッダー・フッター関連がすべて無効になっている', () => {
    const s = settings();
    expect(s.header.enabled).toBe(false);
    expect(s.footer.enabled).toBe(false);
    expect(s.showPageNumber).toBe(false);
    expect(s.showDocumentTitle).toBe(false);
    expect(s.showSourceUrl).toBe(false);
    expect(s.showFetchedAt).toBe(false);
    expect(s.showPrintedAt).toBe(false);
  });

  it('既定では帯が確保されず、本文が印刷可能領域いっぱいを使える', () => {
    const layout = computeContentAreaLayout('portrait', MARGINS, settings());
    expect(layout.headerBandMm).toBe(0);
    expect(layout.footerBandMm).toBe(0);
    // A4縦297mm - 上下余白10mmずつ = 277mm
    expect(layout.contentHeightMm).toBeCloseTo(277, 5);
    expect(layout.contentTopMm).toBeCloseTo(10, 5);
  });

  it('既定ではヘッダー・フッターのDOMを出力しない', () => {
    const html = buildA4WrapperHtml({
      orientation: 'portrait',
      margins: MARGINS,
      pageSettings: settings(),
      documentTitle: 'テスト文書',
      sourceUrl: 'https://example.com/',
      fetchedAt: '2026-01-01T00:00:00.000Z',
      pages: [{ contentHtml: '<p>本文</p>' }],
    });
    // クラス名はCSS定義にも現れるため、実際の要素として出力されていないことを確認する
    expect(html).not.toContain('<div class="pf-header">');
    expect(html).not.toContain('<div class="pf-footer">');
  });
});

describe('フッター帯の確保とフッター描画の整合性', () => {
  // 帯を確保する条件と実際に描画する条件がずれると、フッターが本文に重なる(§6.3)。
  const cases: { label: string; overrides: Partial<PageSettings> }[] = [
    { label: 'ページ番号', overrides: { showPageNumber: true } },
    { label: '文書タイトル', overrides: { showDocumentTitle: true } },
    { label: '出典URL', overrides: { showSourceUrl: true } },
    { label: '取得日時', overrides: { showFetchedAt: true } },
    { label: '印刷日時', overrides: { showPrintedAt: true } },
    { label: 'フッターテキスト', overrides: { footer: { enabled: true, text: '社外秘' } } },
  ];

  for (const { label, overrides } of cases) {
    it(`${label}のみ有効にした場合、フッターが描画され帯も確保される`, () => {
      const s = settings(overrides);
      const layout = computeContentAreaLayout('portrait', MARGINS, s);
      const html = buildA4WrapperHtml({
        orientation: 'portrait',
        margins: MARGINS,
        pageSettings: s,
        documentTitle: 'テスト文書',
        sourceUrl: 'https://example.com/',
        fetchedAt: '2026-01-01T00:00:00.000Z',
        pages: [{ contentHtml: '<p>本文</p>' }],
      });

      expect(html).toContain('<div class="pf-footer">');
      expect(layout.footerBandMm).toBeGreaterThan(0);
      // 帯の分だけ本文領域が狭くなる
      expect(layout.contentHeightMm).toBeLessThan(277);
    });
  }

  it('ヘッダーを有効にすると帯が確保され、本文の開始位置が下がる', () => {
    const s = settings({ header: { enabled: true, text: '見出し' } });
    const layout = computeContentAreaLayout('portrait', MARGINS, s);
    expect(layout.headerBandMm).toBeGreaterThan(0);
    expect(layout.contentTopMm).toBeGreaterThan(10);
  });
});
