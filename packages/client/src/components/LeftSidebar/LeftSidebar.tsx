import React, { useEffect, useState } from 'react';
import {
  MAX_IMAGE_QUALITY,
  MAX_MARGIN_MM,
  MAX_SCALE_PERCENT,
  MAX_VIEWPORT_WIDTH_PX,
  MIN_IMAGE_QUALITY,
  MIN_MARGIN_MM,
  MIN_SCALE_PERCENT,
  MIN_VIEWPORT_WIDTH_PX,
  PageSettingsSchema,
  PaginationRuleSchema,
  RenderingSettingsSchema,
  SAFE_MARGIN_WARNING_THRESHOLD_MM,
  type PageSettings,
  type PaginationRule,
  type RenderingSettings,
} from '@printfit/shared';
import { useJob } from '../../state/JobContext';
import { Field } from './Field';
import styles from './LeftSidebar.module.css';

const DEFAULT_PAGE_SETTINGS = PageSettingsSchema.parse({});
const DEFAULT_RENDERING_SETTINGS = RenderingSettingsSchema.parse({});
const DEFAULT_PAGINATION_RULE = PaginationRuleSchema.parse({});

export function LeftSidebar(): React.ReactElement {
  const { job, patchSettings, phase } = useJob();
  const [pageSettings, setPageSettings] = useState<PageSettings>(DEFAULT_PAGE_SETTINGS);
  const [renderingSettings, setRenderingSettings] = useState<RenderingSettings>(DEFAULT_RENDERING_SETTINGS);
  const [paginationRule, setPaginationRule] = useState<PaginationRule>(DEFAULT_PAGINATION_RULE);
  const [dirty, setDirty] = useState(false);

  // job.id変化時(新規ジョブ読み込み時)のみ下書きを同期する。job全体を依存に含めると
  // 再レンダリング完了などのポーリング更新のたびに編集中の下書きが上書きされてしまうため意図的に除外する。
  useEffect(() => {
    if (job) {
      setPageSettings(job.pageSettings);
      setRenderingSettings(job.renderingSettings);
      setPaginationRule(job.paginationRule);
      setDirty(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job?.id]);

  const patchPage = <K extends keyof PageSettings>(key: K, value: PageSettings[K]): void => {
    setPageSettings((prev) => ({ ...prev, [key]: value }));
    setDirty(true);
  };
  const patchRendering = <K extends keyof RenderingSettings>(key: K, value: RenderingSettings[K]): void => {
    setRenderingSettings((prev) => ({ ...prev, [key]: value }));
    setDirty(true);
  };
  const patchPagination = <K extends keyof PaginationRule>(key: K, value: PaginationRule[K]): void => {
    setPaginationRule((prev) => ({ ...prev, [key]: value }));
    setDirty(true);
  };

  const applying = phase === 'submitting' || phase === 'polling';

  const handleApply = (): void => {
    void patchSettings({ pageSettings, renderingSettings, paginationRule });
    setDirty(false);
  };

  const handleResetDefaults = (): void => {
    setPageSettings(DEFAULT_PAGE_SETTINGS);
    setRenderingSettings(DEFAULT_RENDERING_SETTINGS);
    setPaginationRule(DEFAULT_PAGINATION_RULE);
    setDirty(true);
  };

  const marginTooSmall =
    pageSettings.margins.top < SAFE_MARGIN_WARNING_THRESHOLD_MM ||
    pageSettings.margins.right < SAFE_MARGIN_WARNING_THRESHOLD_MM ||
    pageSettings.margins.bottom < SAFE_MARGIN_WARNING_THRESHOLD_MM ||
    pageSettings.margins.left < SAFE_MARGIN_WARNING_THRESHOLD_MM;

  return (
    <nav className={styles.sidebar} aria-label="出力設定">
      <fieldset className={styles.section}>
        <legend className={styles.sectionTitle}>出力モード</legend>
        <div className={styles.radioGroup} role="radiogroup" aria-label="出力モード">
          <label className={styles.radioOption}>
            <input
              type="radio"
              name="outputMode"
              checked={renderingSettings.outputMode === 'wysiwyg'}
              onChange={() => patchRendering('outputMode', 'wysiwyg')}
            />
            <span>
              <strong>見たまま優先モード</strong>
              <br />
              画面表示をスクリーンショットとしてA4へ配置します。見た目の再現性を最優先し、印刷崩れを防ぎます。
              文字選択・検索は基本的にできません。
            </span>
          </label>
          <label className={styles.radioOption}>
            <input
              type="radio"
              name="outputMode"
              checked={renderingSettings.outputMode === 'text-preserve'}
              onChange={() => patchRendering('outputMode', 'text-preserve')}
            />
            <span>
              <strong>テキスト保持モード</strong>
              <br />
              DOMとスタイルを再構成してA4へ収めます。文字選択・検索・コピーを保持しますが、
              元ページとの見た目の再現性は見たまま優先モードより低下する場合があります。
            </span>
          </label>
        </div>
      </fieldset>

      <fieldset className={styles.section}>
        <legend className={styles.sectionTitle}>用紙方向</legend>
        <div className={styles.radioGroup} role="radiogroup" aria-label="用紙方向">
          <label className={styles.radioOptionInline}>
            <input
              type="radio"
              name="orientation"
              checked={pageSettings.orientation === 'portrait'}
              onChange={() => patchPage('orientation', 'portrait')}
            />
            A4縦(210×297mm)
          </label>
          <label className={styles.radioOptionInline}>
            <input
              type="radio"
              name="orientation"
              checked={pageSettings.orientation === 'landscape'}
              onChange={() => patchPage('orientation', 'landscape')}
            />
            A4横(297×210mm)
          </label>
        </div>
      </fieldset>

      <fieldset className={styles.section}>
        <legend className={styles.sectionTitle}>余白 (mm)</legend>
        <div className={styles.grid2}>
          {(['top', 'right', 'bottom', 'left'] as const).map((side) => (
            <Field key={side} label={{ top: '上', right: '右', bottom: '下', left: '左' }[side]} htmlFor={`margin-${side}`}>
              <input
                id={`margin-${side}`}
                type="number"
                min={MIN_MARGIN_MM}
                max={MAX_MARGIN_MM}
                value={pageSettings.margins[side]}
                onChange={(e) =>
                  patchPage('margins', { ...pageSettings.margins, [side]: Number(e.target.value) })
                }
                className={styles.numberInput}
              />
            </Field>
          ))}
        </div>
        {marginTooSmall && (
          <p className={styles.warningText} role="alert">
            <span aria-hidden="true">⚠</span> 余白が{SAFE_MARGIN_WARNING_THRESHOLD_MM}mm未満です。
            プリンターの印刷不能領域と重なり、端が欠ける場合があります。
          </p>
        )}
      </fieldset>

      <fieldset className={styles.section}>
        <legend className={styles.sectionTitle}>倍率・画面幅</legend>
        <Field label={`倍率 (${pageSettings.scalePercent}%)`} htmlFor="scale">
          <input
            id="scale"
            type="range"
            min={MIN_SCALE_PERCENT}
            max={MAX_SCALE_PERCENT}
            value={pageSettings.scalePercent}
            onChange={(e) => patchPage('scalePercent', Number(e.target.value))}
          />
        </Field>
        <Field
          label={`画面幅 (${renderingSettings.viewportWidthPx}px)`}
          htmlFor="viewport-width"
          hint="対象ページを描画する際のブラウザ画面幅です"
        >
          <input
            id="viewport-width"
            type="range"
            min={MIN_VIEWPORT_WIDTH_PX}
            max={MAX_VIEWPORT_WIDTH_PX}
            step={10}
            value={renderingSettings.viewportWidthPx}
            onChange={(e) => patchRendering('viewportWidthPx', Number(e.target.value))}
          />
        </Field>
        <Field label={`画像品質 (${pageSettings.imageQuality})`} htmlFor="image-quality">
          <input
            id="image-quality"
            type="range"
            min={MIN_IMAGE_QUALITY}
            max={MAX_IMAGE_QUALITY}
            value={pageSettings.imageQuality}
            onChange={(e) => patchPage('imageQuality', Number(e.target.value))}
          />
        </Field>
        <label className={styles.checkboxOption}>
          <input
            type="checkbox"
            checked={pageSettings.printBackground}
            onChange={(e) => patchPage('printBackground', e.target.checked)}
          />
          背景色・背景画像を印刷する
        </label>
      </fieldset>

      <fieldset className={styles.section}>
        <legend className={styles.sectionTitle}>ヘッダー・フッター</legend>
        <label className={styles.checkboxOption}>
          <input
            type="checkbox"
            checked={pageSettings.header.enabled}
            onChange={(e) => patchPage('header', { ...pageSettings.header, enabled: e.target.checked })}
          />
          ヘッダーを表示する
        </label>
        {pageSettings.header.enabled && (
          <input
            type="text"
            className={styles.textInput}
            placeholder="ヘッダーに表示するテキスト(未入力時は文書タイトル)"
            value={pageSettings.header.text}
            onChange={(e) => patchPage('header', { ...pageSettings.header, text: e.target.value })}
          />
        )}
        <label className={styles.checkboxOption}>
          <input
            type="checkbox"
            checked={pageSettings.footer.enabled}
            onChange={(e) => patchPage('footer', { ...pageSettings.footer, enabled: e.target.checked })}
          />
          フッターにテキストを追加する
        </label>
        {pageSettings.footer.enabled && (
          <input
            type="text"
            className={styles.textInput}
            placeholder="フッターに追加するテキスト"
            value={pageSettings.footer.text}
            onChange={(e) => patchPage('footer', { ...pageSettings.footer, text: e.target.value })}
          />
        )}
        <label className={styles.checkboxOption}>
          <input
            type="checkbox"
            checked={pageSettings.showPageNumber}
            onChange={(e) => patchPage('showPageNumber', e.target.checked)}
          />
          ページ番号を表示する
        </label>
        <label className={styles.checkboxOption}>
          <input
            type="checkbox"
            checked={pageSettings.showDocumentTitle}
            onChange={(e) => patchPage('showDocumentTitle', e.target.checked)}
          />
          文書タイトルを表示する
        </label>
        <label className={styles.checkboxOption}>
          <input
            type="checkbox"
            checked={pageSettings.showSourceUrl}
            onChange={(e) => patchPage('showSourceUrl', e.target.checked)}
          />
          出典URLを表示する
        </label>
        {pageSettings.showSourceUrl && (
          <div className={styles.radioGroup} role="radiogroup" aria-label="長いURLの表示方法">
            <label className={styles.radioOptionInline}>
              <input
                type="radio"
                name="urlWrapMode"
                checked={pageSettings.urlWrapMode === 'truncate'}
                onChange={() => patchPage('urlWrapMode', 'truncate')}
              />
              省略する
            </label>
            <label className={styles.radioOptionInline}>
              <input
                type="radio"
                name="urlWrapMode"
                checked={pageSettings.urlWrapMode === 'wrap'}
                onChange={() => patchPage('urlWrapMode', 'wrap')}
              />
              折り返す
            </label>
          </div>
        )}
        <label className={styles.checkboxOption}>
          <input
            type="checkbox"
            checked={pageSettings.showFetchedAt}
            onChange={(e) => patchPage('showFetchedAt', e.target.checked)}
          />
          取得日時を表示する
        </label>
        <label className={styles.checkboxOption}>
          <input
            type="checkbox"
            checked={pageSettings.showPrintedAt}
            onChange={(e) => patchPage('showPrintedAt', e.target.checked)}
          />
          印刷日時を表示する
        </label>
      </fieldset>

      <fieldset className={styles.section}>
        <legend className={styles.sectionTitle}>固定要素・分割ルール</legend>
        <Field label="固定ヘッダー等の処理方法" htmlFor="fixed-handling">
          <select
            id="fixed-handling"
            value={renderingSettings.fixedElementHandling}
            onChange={(e) => patchRendering('fixedElementHandling', e.target.value as RenderingSettings['fixedElementHandling'])}
            className={styles.select}
          >
            <option value="convert-static">通常配置に変換する(推奨)</option>
            <option value="hide-duplicates">現在位置に固定し重複表示を防ぐ</option>
            <option value="keep">そのまま維持する(重複表示の可能性あり)</option>
            <option value="hide">非表示にする(広告バナー・フローティングボタンなど向け)</option>
          </select>
        </Field>
        <Field label="分割戦略" htmlFor="split-strategy">
          <select
            id="split-strategy"
            value={paginationRule.strategy}
            onChange={(e) => patchPagination('strategy', e.target.value as PaginationRule['strategy'])}
            className={styles.select}
          >
            <option value="auto">自動(要素境界を優先)</option>
            <option value="manual">手動(右パネルで指定した位置のみ)</option>
          </select>
        </Field>
        <Field label="印刷可能領域より大きい要素の扱い" htmlFor="oversized-handling">
          <select
            id="oversized-handling"
            value={paginationRule.oversizedElementHandling}
            onChange={(e) =>
              patchPagination('oversizedElementHandling', e.target.value as PaginationRule['oversizedElementHandling'])
            }
            className={styles.select}
          >
            <option value="split">複数ページへ分割する</option>
            <option value="shrink">縮小して1ページに収める(見たまま優先モードのみ)</option>
            <option value="warn">はみ出し警告のみ表示する</option>
          </select>
        </Field>
      </fieldset>

      <details className={styles.section}>
        <summary className={styles.sectionTitle}>詳細設定</summary>
        <label className={styles.checkboxOption}>
          <input
            type="checkbox"
            checked={renderingSettings.javascriptEnabled}
            onChange={(e) => patchRendering('javascriptEnabled', e.target.checked)}
          />
          JavaScriptを有効にする
        </label>
        <label className={styles.checkboxOption}>
          <input
            type="checkbox"
            checked={renderingSettings.autoScroll}
            onChange={(e) => patchRendering('autoScroll', e.target.checked)}
          />
          ページ全体を自動スクロールする
        </label>
        <label className={styles.checkboxOption}>
          <input
            type="checkbox"
            checked={renderingSettings.waitForLazyImages}
            onChange={(e) => patchRendering('waitForLazyImages', e.target.checked)}
          />
          遅延読み込み画像の読込みを待つ
        </label>
        <Field label="読み込み完了条件" htmlFor="wait-until">
          <select
            id="wait-until"
            value={renderingSettings.waitUntil}
            onChange={(e) => patchRendering('waitUntil', e.target.value as RenderingSettings['waitUntil'])}
            className={styles.select}
          >
            <option value="load">load</option>
            <option value="domcontentloaded">domcontentloaded</option>
            <option value="networkidle">networkidle(推奨)</option>
          </select>
        </Field>
        <Field label={`追加待機時間 (${renderingSettings.waitTimeMs}ms)`} htmlFor="wait-time">
          <input
            id="wait-time"
            type="range"
            min={0}
            max={10000}
            step={500}
            value={renderingSettings.waitTimeMs}
            onChange={(e) => patchRendering('waitTimeMs', Number(e.target.value))}
          />
        </Field>
        <Field
          label={`Cookie同意待機時間 (${renderingSettings.cookieConsentWaitMs}ms)`}
          htmlFor="cookie-wait"
          hint="Cookie同意ダイアログ等を手動で閉じるための追加待機時間です。自動での同意操作は行いません"
        >
          <input
            id="cookie-wait"
            type="range"
            min={0}
            max={30000}
            step={1000}
            value={renderingSettings.cookieConsentWaitMs}
            onChange={(e) => patchRendering('cookieConsentWaitMs', Number(e.target.value))}
          />
        </Field>
        <Field label={`読み込みタイムアウト (${renderingSettings.timeoutMs}ms)`} htmlFor="timeout">
          <input
            id="timeout"
            type="range"
            min={5000}
            max={120000}
            step={5000}
            value={renderingSettings.timeoutMs}
            onChange={(e) => patchRendering('timeoutMs', Number(e.target.value))}
          />
        </Field>
        <Field label={`最大処理時間 (${Math.round(renderingSettings.maxProcessingTimeMs / 1000)}秒)`} htmlFor="max-time">
          <input
            id="max-time"
            type="range"
            min={5000}
            max={300000}
            step={5000}
            value={renderingSettings.maxProcessingTimeMs}
            onChange={(e) => patchRendering('maxProcessingTimeMs', Number(e.target.value))}
          />
        </Field>
        <Field label={`最大ページ数 (${renderingSettings.maxPages})`} htmlFor="max-pages">
          <input
            id="max-pages"
            type="number"
            min={1}
            max={300}
            value={renderingSettings.maxPages}
            onChange={(e) => patchRendering('maxPages', Number(e.target.value))}
            className={styles.numberInput}
          />
        </Field>
      </details>

      <div className={styles.footerActions}>
        <button type="button" className={styles.resetButton} onClick={handleResetDefaults}>
          既定値に戻す
        </button>
        <button type="button" className={styles.applyButton} onClick={handleApply} disabled={!dirty || applying}>
          {applying ? '適用中…' : '適用して再生成'}
        </button>
      </div>
    </nav>
  );
}
