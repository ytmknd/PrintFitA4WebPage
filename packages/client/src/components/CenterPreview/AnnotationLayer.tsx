import React, { useCallback, useRef, useState } from 'react';
import { DEFAULT_UNDERLINE_THICKNESS_MM, type Annotation, type AnnotationType } from '@printfit/shared';
import styles from './CenterPreview.module.css';

export interface DraftAnnotationInput {
  type: AnnotationType;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
}

interface AnnotationLayerProps {
  annotations: Annotation[];
  pageNumber: number;
  widthMm: number;
  heightMm: number;
  /** 現在選択中の描画ツール。nullの場合は新規描画せず、既存の削除のみ受け付ける */
  tool: AnnotationType | null;
  color: string;
  onCreate: (input: DraftAnnotationInput) => void;
  onDelete: (id: string) => void;
}

/**
 * アンダーラインは高さ固定の帯として、ドラッグの開始Y座標を中心に配置する。
 * 四角で囲むの線の太さも同じ値を用いる(サーバー側composeDocument.tsのボーダー幅と共通)。
 */
const UNDERLINE_THICKNESS_MM = DEFAULT_UNDERLINE_THICKNESS_MM;
/** 誤クリックで極小のアノテーションが生成されるのを防ぐ最小サイズ */
const MIN_SIZE_MM = 2;

const TYPE_LABEL: Record<AnnotationType, string> = {
  highlight: '蛍光ペン',
  underline: 'アンダーライン',
  box: '四角で囲む',
};

interface MmPoint {
  xMm: number;
  yMm: number;
}

function buildRect(tool: AnnotationType, start: MmPoint, current: MmPoint): DraftAnnotationInput {
  if (tool === 'underline') {
    const left = Math.min(start.xMm, current.xMm);
    const right = Math.max(start.xMm, current.xMm);
    return {
      type: 'underline',
      xMm: left,
      yMm: Math.max(0, start.yMm - UNDERLINE_THICKNESS_MM / 2),
      widthMm: right - left,
      heightMm: UNDERLINE_THICKNESS_MM,
    };
  }
  return {
    type: tool,
    xMm: Math.min(start.xMm, current.xMm),
    yMm: Math.min(start.yMm, current.yMm),
    widthMm: Math.abs(current.xMm - start.xMm),
    heightMm: Math.abs(current.yMm - start.yMm),
  };
}

function rectStyle(rect: { xMm: number; yMm: number; widthMm: number; heightMm: number }, widthMm: number, heightMm: number): React.CSSProperties {
  return {
    left: `${(rect.xMm / widthMm) * 100}%`,
    top: `${(rect.yMm / heightMm) * 100}%`,
    width: `${(rect.widthMm / widthMm) * 100}%`,
    height: `${(rect.heightMm / heightMm) * 100}%`,
  };
}

export function AnnotationLayer({
  annotations,
  pageNumber,
  widthMm,
  heightMm,
  tool,
  color,
  onCreate,
  onDelete,
}: AnnotationLayerProps): React.ReactElement {
  const containerRef = useRef<HTMLDivElement>(null);
  const dragStartRef = useRef<MmPoint | null>(null);
  const [draft, setDraft] = useState<DraftAnnotationInput | null>(null);

  const toMm = useCallback(
    (clientX: number, clientY: number): MmPoint | null => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect || rect.width === 0 || rect.height === 0) return null;
      const fracX = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      const fracY = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
      return { xMm: fracX * widthMm, yMm: fracY * heightMm };
    },
    [widthMm, heightMm],
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (!tool) return;
    const point = toMm(e.clientX, e.clientY);
    if (!point) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStartRef.current = point;
    setDraft(buildRect(tool, point, point));
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>): void => {
    const start = dragStartRef.current;
    if (!start || !tool) return;
    const point = toMm(e.clientX, e.clientY);
    if (!point) return;
    setDraft(buildRect(tool, start, point));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>): void => {
    const start = dragStartRef.current;
    dragStartRef.current = null;
    if (!start || !tool) {
      setDraft(null);
      return;
    }
    e.currentTarget.releasePointerCapture(e.pointerId);
    const point = toMm(e.clientX, e.clientY);
    const rect = point ? buildRect(tool, start, point) : null;
    setDraft(null);
    if (rect && rect.widthMm >= MIN_SIZE_MM && rect.heightMm >= MIN_SIZE_MM) {
      onCreate(rect);
    }
  };

  const draftStyle: React.CSSProperties | undefined = draft ? { ...rectStyle(draft, widthMm, heightMm) } : undefined;
  if (draft && draftStyle) {
    if (draft.type === 'box') {
      // ドラッグ中のプレビューも、確定後の四角囲み(アンダーラインと同じ太さ)に近い見た目にする
      const containerWidthPx = containerRef.current?.getBoundingClientRect().width ?? 0;
      const borderPx = containerWidthPx > 0 ? Math.max(1, (UNDERLINE_THICKNESS_MM / widthMm) * containerWidthPx) : 1.5;
      draftStyle.border = `${borderPx}px solid ${color}`;
      draftStyle.backgroundColor = 'transparent';
    } else {
      draftStyle.backgroundColor = color;
      draftStyle.opacity = draft.type === 'highlight' ? 0.35 : 0.45;
    }
  }

  return (
    <div
      ref={containerRef}
      className={tool ? `${styles.annotationLayer} ${styles.annotationLayerActive}` : styles.annotationLayer}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    >
      {annotations.map((a) => (
        <div key={a.id} className={styles.annotationExisting} style={rectStyle(a, widthMm, heightMm)}>
          <button
            type="button"
            className={styles.annotationDelete}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onDelete(a.id);
            }}
            aria-label={`${pageNumber}ページの${TYPE_LABEL[a.type]}を削除`}
            title={`${TYPE_LABEL[a.type]}を削除`}
          >
            ×
          </button>
        </div>
      ))}
      {draft && <div className={styles.annotationDraft} style={draftStyle} aria-hidden="true" />}
    </div>
  );
}
