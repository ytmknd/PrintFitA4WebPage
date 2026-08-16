import React, { useState } from 'react';
import { getA4SizeMm, type AnnotationType } from '@printfit/shared';
import { useJob } from '../../state/JobContext';
import { pagePngUrl } from '../../api/client';
import { PageThumbnail } from './PageThumbnail';
import type { DraftAnnotationInput } from './AnnotationLayer';
import styles from './CenterPreview.module.css';

const STATUS_LABEL: Record<string, string> = {
  queued: '待機中です…',
  loading: 'ページを読み込んでいます…',
  rendering: 'A4ページへ変換しています…',
  paginating: 'ページ分割を計算しています…',
  completed: '完了しました',
  failed: '処理に失敗しました',
};

const ANNOTATION_TOOLS: { id: AnnotationType; label: string }[] = [
  { id: 'highlight', label: '蛍光ペン' },
  { id: 'underline', label: 'アンダーライン' },
  { id: 'box', label: '四角で囲む' },
];

const ANNOTATION_COLORS = ['#ffeb3b', '#ff8a80', '#a5d6a7', '#82b1ff', '#ffb74d'];

export function CenterPreview(): React.ReactElement {
  const { job, phase, errorMessage, setManualSplit, resetManualSplits, addAnnotation, removeAnnotation } = useJob();
  const [viewMode, setViewMode] = useState<'single' | 'continuous'>('continuous');
  const [zoom, setZoom] = useState(0.6);
  const [currentPage, setCurrentPage] = useState(1);
  const [annotationTool, setAnnotationTool] = useState<AnnotationType | null>(null);
  const [annotationColor, setAnnotationColor] = useState(ANNOTATION_COLORS[0]!);

  if (!job) {
    return (
      <div className={styles.empty}>
        <p>URLを入力するか、HTMLを貼り付け、またはファイルを開いてプレビューを開始してください。</p>
        <p className={styles.privacyNote}>
          この処理はすべてローカルPC上で実行されます。取得したページやPDFは、明示的に保存操作をしない限り
          サーバー上に永続保存されません。
        </p>
      </div>
    );
  }

  const isBusy = phase === 'submitting' || phase === 'polling';
  const { widthMm, heightMm } = getA4SizeMm(job.pageSettings.orientation);
  const aspect = widthMm / heightMm;

  const pagesToShow = viewMode === 'single' ? job.pages.filter((p) => p.pageNumber === currentPage) : job.pages;

  // 分割位置のドラッグ調整は、画像を切り出して配置する見たまま優先モードでのみ意味を持つ。
  // テキスト保持モードの改ページはChromiumのネイティブ処理に委ねているため対象外(layoutが渡されない)。
  const canAdjustSplits = job.status === 'completed' && job.layout !== undefined && job.pages.length > 1;
  const hasManualSplits = job.paginationRule.manualSplitPositionsPx.length > 0;

  // 蛍光ペン等のアノテーションもページの寸法情報(layout)を前提に配置するため、
  // 分割位置ドラッグ調整と同様に見たまま優先モードでのみ有効にする。
  const canAnnotate = job.status === 'completed' && job.layout !== undefined;

  const handleCreateAnnotation = (pageNumber: number, input: DraftAnnotationInput): void => {
    void addAnnotation({ pageNumber, ...input, color: annotationColor });
  };

  return (
    <div className={styles.wrapper}>
      <div className={styles.toolbar} role="toolbar" aria-label="プレビュー操作">
        <div className={styles.toolbarGroup}>
          <button
            type="button"
            className={viewMode === 'continuous' ? styles.toggleActive : styles.toggle}
            onClick={() => setViewMode('continuous')}
            aria-pressed={viewMode === 'continuous'}
          >
            連続表示
          </button>
          <button
            type="button"
            className={viewMode === 'single' ? styles.toggleActive : styles.toggle}
            onClick={() => setViewMode('single')}
            aria-pressed={viewMode === 'single'}
          >
            1ページ表示
          </button>
        </div>

        {viewMode === 'single' && job.pages.length > 0 && (
          <div className={styles.toolbarGroup}>
            <button type="button" onClick={() => setCurrentPage((p) => Math.max(1, p - 1))} disabled={currentPage <= 1}>
              前へ
            </button>
            <span aria-live="polite">
              {currentPage} / {job.pages.length} ページ
            </span>
            <button
              type="button"
              onClick={() => setCurrentPage((p) => Math.min(job.pages.length, p + 1))}
              disabled={currentPage >= job.pages.length}
            >
              次へ
            </button>
          </div>
        )}

        {canAnnotate && (
          <div className={styles.toolbarGroup} role="group" aria-label="アノテーションツール">
            <button
              type="button"
              className={annotationTool === null ? styles.toggleActive : styles.toggle}
              onClick={() => setAnnotationTool(null)}
              aria-pressed={annotationTool === null}
            >
              選択
            </button>
            {ANNOTATION_TOOLS.map((t) => (
              <button
                key={t.id}
                type="button"
                className={annotationTool === t.id ? styles.toggleActive : styles.toggle}
                onClick={() => setAnnotationTool(t.id)}
                aria-pressed={annotationTool === t.id}
              >
                {t.label}
              </button>
            ))}
            <span className={styles.colorSwatchGroup} role="group" aria-label="アノテーションの色">
              {ANNOTATION_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={c === annotationColor ? styles.colorSwatchActive : styles.colorSwatch}
                  style={{ backgroundColor: c }}
                  onClick={() => setAnnotationColor(c)}
                  aria-label={`色を${c}にする`}
                  aria-pressed={c === annotationColor}
                />
              ))}
            </span>
          </div>
        )}

        <div className={styles.toolbarGroup}>
          <label htmlFor="pf-zoom" className={styles.zoomLabel}>
            プレビュー表示倍率(実際の出力倍率とは別です)
          </label>
          <input
            id="pf-zoom"
            type="range"
            min={0.2}
            max={1.5}
            step={0.05}
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
          />
          <span>{Math.round(zoom * 100)}%</span>
        </div>
      </div>

      <div className={styles.statusBar} aria-live="polite">
        {isBusy && (
          <span className={styles.statusBusy}>
            <span className={styles.spinner} aria-hidden="true" /> {STATUS_LABEL[job.status] ?? '処理中です…'}
          </span>
        )}
        {job.status === 'failed' && (
          <span className={styles.statusError} role="alert">
            {errorMessage ?? '処理に失敗しました。設定を見直して再試行してください。'}
          </span>
        )}
        {job.status === 'completed' && (
          <span className={styles.statusOk}>
            {job.pages.length}ページ生成されました
            {job.warnings.length > 0 && `(警告 ${job.warnings.length}件。右パネルをご確認ください)`}
          </span>
        )}
      </div>

      {canAdjustSplits && (
        <div className={styles.splitHint}>
          <span>
            各ページの青い分割線をドラッグすると改ページ位置を調整できます
            (線を選択して矢印キーでも操作できます)。調整した位置より後ろのページは自動で再配置されます。
          </span>
          {hasManualSplits && (
            <button type="button" className={styles.linkButton} onClick={() => void resetManualSplits()}>
              自動の分割位置に戻す
            </button>
          )}
        </div>
      )}

      {canAnnotate && annotationTool !== null && (
        <div className={styles.splitHint}>
          <span>
            ページ上をドラッグすると{ANNOTATION_TOOLS.find((t) => t.id === annotationTool)?.label}
            を描画できます。既存の描画は右上の「×」で削除できます。設定は再レンダリング後にプレビューへ反映されます。
          </span>
        </div>
      )}

      <div className={viewMode === 'continuous' ? styles.pageList : styles.singlePageArea}>
        {pagesToShow.map((page) => (
          <PageThumbnail
            key={page.pageNumber}
            page={page}
            imageUrl={pagePngUrl(job.id, page.pageNumber)}
            aspect={aspect}
            zoom={zoom}
            margins={job.pageSettings.margins}
            widthMm={widthMm}
            heightMm={heightMm}
            layout={job.layout}
            isLastPage={page.pageNumber >= job.pages.length}
            onSplitChange={
              canAdjustSplits
                ? (newY1) => void setManualSplit(page.pageNumber - 1, newY1)
                : undefined
            }
            annotations={canAnnotate ? job.annotations.filter((a) => a.pageNumber === page.pageNumber) : []}
            annotationTool={canAnnotate ? annotationTool : null}
            annotationColor={annotationColor}
            onCreateAnnotation={
              canAnnotate ? (input) => handleCreateAnnotation(page.pageNumber, input) : undefined
            }
            onDeleteAnnotation={canAnnotate ? (id) => void removeAnnotation(id) : undefined}
          />
        ))}
        {job.status === 'completed' && job.pages.length === 0 && (
          <p>ページが生成されませんでした。設定(除外ページ等)をご確認ください。</p>
        )}
      </div>
    </div>
  );
}
