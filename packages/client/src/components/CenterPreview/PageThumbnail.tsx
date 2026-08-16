import React, { useState } from 'react';
import type { Annotation, AnnotationType, LayoutInfo, Margins, PageInfo } from '@printfit/shared';
import { SplitHandle } from './SplitHandle';
import { AnnotationLayer, type DraftAnnotationInput } from './AnnotationLayer';
import styles from './CenterPreview.module.css';

const BASE_WIDTH_PX = 480;

interface PageThumbnailProps {
  page: PageInfo;
  imageUrl: string;
  aspect: number;
  zoom: number;
  margins: Margins;
  widthMm: number;
  heightMm: number;
  /** 見たまま優先モードでのみ渡される。分割線のドラッグ調整に使う */
  layout?: LayoutInfo;
  /** 最終ページの後ろには分割位置が存在しないためハンドルを表示しない */
  isLastPage: boolean;
  onSplitChange?: (newSourceY1: number) => void;
  /** アノテーション機能(見たまま優先モードのみ)。空配列/nullでも安全に扱えるよう既定値を用意 */
  annotations?: Annotation[];
  annotationTool?: AnnotationType | null;
  annotationColor?: string;
  onCreateAnnotation?: (input: DraftAnnotationInput) => void;
  onDeleteAnnotation?: (id: string) => void;
}

export function PageThumbnail({
  page,
  imageUrl,
  aspect,
  zoom,
  margins,
  widthMm,
  heightMm,
  layout,
  isLastPage,
  onSplitChange,
  annotations = [],
  annotationTool = null,
  annotationColor = '#ffeb3b',
  onCreateAnnotation,
  onDeleteAnnotation,
}: PageThumbnailProps): React.ReactElement {
  const [imgError, setImgError] = useState(false);
  const width = BASE_WIDTH_PX * zoom;
  const height = width / aspect;

  const insetTop = (margins.top / heightMm) * 100;
  const insetBottom = (margins.bottom / heightMm) * 100;
  const insetLeft = (margins.left / widthMm) * 100;
  const insetRight = (margins.right / widthMm) * 100;

  const sourceY0 = page.splitPositionsPx?.[0];
  const sourceY1 = page.splitPositionsPx?.[1];
  const canAdjustSplit =
    !isLastPage &&
    layout !== undefined &&
    onSplitChange !== undefined &&
    typeof sourceY0 === 'number' &&
    typeof sourceY1 === 'number';

  return (
    <figure className={styles.pageCard} style={{ width }}>
      <div
        className={page.overflow ? `${styles.pageSheet} ${styles.pageSheetOverflow}` : styles.pageSheet}
        style={{ width, height }}
      >
        {!imgError ? (
          <img
            src={imageUrl}
            alt={`${page.pageNumber}ページ目のA4プレビュー`}
            className={styles.pageImage}
            onError={() => setImgError(true)}
          />
        ) : (
          <div className={styles.pageImageError}>画像を読み込めませんでした</div>
        )}
        <div
          className={styles.printableArea}
          style={{ top: `${insetTop}%`, bottom: `${insetBottom}%`, left: `${insetLeft}%`, right: `${insetRight}%` }}
          aria-hidden="true"
        />
        {canAdjustSplit && (
          <SplitHandle
            layout={layout}
            sourceY0={sourceY0}
            sourceY1={sourceY1}
            cardHeightPx={height}
            onCommit={onSplitChange}
          />
        )}
        {onCreateAnnotation && onDeleteAnnotation && (
          <AnnotationLayer
            annotations={annotations}
            pageNumber={page.pageNumber}
            widthMm={widthMm}
            heightMm={heightMm}
            tool={annotationTool}
            color={annotationColor}
            onCreate={onCreateAnnotation}
            onDelete={onDeleteAnnotation}
          />
        )}
      </div>
      <figcaption className={styles.pageCaption}>
        <span>{page.pageNumber}ページ</span>
        {page.overflow && (
          <span className={styles.badgeDanger}>
            <span aria-hidden="true">⚠</span> はみ出しあり
          </span>
        )}
        {page.lowResolution && (
          <span className={styles.badgeWarning}>
            <span aria-hidden="true">△</span> 解像度不足の可能性
          </span>
        )}
      </figcaption>
    </figure>
  );
}
