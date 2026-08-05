import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { LayoutInfo } from '@printfit/shared';
import styles from './CenterPreview.module.css';

interface SplitHandleProps {
  layout: LayoutInfo;
  /** このページが元ページのどこから始まるか(CSSピクセル) */
  sourceY0: number;
  /** 現在の分割位置(このページの終わり, CSSピクセル) */
  sourceY1: number;
  /** プレビュー上でのA4用紙の表示高さ(px) */
  cardHeightPx: number;
  /** 分割位置の確定時に呼ばれる */
  onCommit: (newSourceY1: number) => void;
}

/** ページに残す最低限の内容量(印刷可能領域に対する割合)。空ページの生成を防ぐ */
const MIN_FILL_RATIO = 0.1;
/** キーボード操作時の移動量(元ページのCSSピクセル) */
const KEY_STEP_PX = 10;
const KEY_STEP_LARGE_PX = 100;

export function SplitHandle({
  layout,
  sourceY0,
  sourceY1,
  cardHeightPx,
  onCommit,
}: SplitHandleProps): React.ReactElement {
  const [dragY1, setDragY1] = useState<number | null>(null);
  const dragStateRef = useRef<{ pointerY: number; startY1: number } | null>(null);
  const commitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const minY1 = sourceY0 + layout.pageContentHeightSourcePx * MIN_FILL_RATIO;
  const maxY1 = Math.min(
    sourceY0 + layout.pageContentHeightSourcePx,
    layout.totalContentHeightSourcePx,
  );

  const currentY1 = dragY1 ?? sourceY1;
  const clamp = useCallback((y: number) => Math.min(maxY1, Math.max(minY1, y)), [minY1, maxY1]);

  /** 紙面の表示px ↔ 元ページのCSSピクセルの換算係数 */
  const sourcePxPerCardPx = layout.pageHeightMm / cardHeightPx / layout.mmPerSourcePx;

  /** 分割線のカード上端からの位置(表示px) */
  const topPx =
    ((layout.contentTopMm + (currentY1 - sourceY0) * layout.mmPerSourcePx) / layout.pageHeightMm) *
    cardHeightPx;

  useEffect(
    () => () => {
      if (commitTimerRef.current) clearTimeout(commitTimerRef.current);
    },
    [],
  );

  const scheduleCommit = useCallback(
    (value: number) => {
      if (commitTimerRef.current) clearTimeout(commitTimerRef.current);
      // キーボードの連続操作で毎回再レンダリングしないよう、少し待ってから確定する
      commitTimerRef.current = setTimeout(() => {
        setDragY1(null);
        onCommit(Math.round(value));
      }, 500);
    },
    [onCommit],
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>): void => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = { pointerY: e.clientY, startY1: currentY1 };
    setDragY1(currentY1);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>): void => {
    const state = dragStateRef.current;
    if (!state) return;
    const deltaCardPx = e.clientY - state.pointerY;
    setDragY1(clamp(state.startY1 + deltaCardPx * sourcePxPerCardPx));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>): void => {
    const state = dragStateRef.current;
    if (!state) return;
    dragStateRef.current = null;
    e.currentTarget.releasePointerCapture(e.pointerId);
    const finalY1 = dragY1 ?? state.startY1;
    setDragY1(null);
    if (Math.round(finalY1) !== Math.round(sourceY1)) onCommit(Math.round(finalY1));
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>): void => {
    let delta = 0;
    if (e.key === 'ArrowUp') delta = -KEY_STEP_PX;
    else if (e.key === 'ArrowDown') delta = KEY_STEP_PX;
    else if (e.key === 'PageUp') delta = -KEY_STEP_LARGE_PX;
    else if (e.key === 'PageDown') delta = KEY_STEP_LARGE_PX;
    else if (e.key === 'Home') delta = minY1 - currentY1;
    else if (e.key === 'End') delta = maxY1 - currentY1;
    else return;

    e.preventDefault();
    const next = clamp(currentY1 + delta);
    setDragY1(next);
    scheduleCommit(next);
  };

  const usedPercent = Math.round(((currentY1 - sourceY0) / layout.pageContentHeightSourcePx) * 100);
  const isDragging = dragY1 !== null;

  return (
    <div
      className={isDragging ? `${styles.splitHandle} ${styles.splitHandleActive}` : styles.splitHandle}
      style={{ top: `${topPx}px` }}
      role="slider"
      tabIndex={0}
      aria-label="このページの分割位置(ドラッグまたは矢印キーで調整)"
      aria-orientation="vertical"
      aria-valuemin={Math.round(minY1)}
      aria-valuemax={Math.round(maxY1)}
      aria-valuenow={Math.round(currentY1)}
      aria-valuetext={`ページ使用量 ${usedPercent}%`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onKeyDown={handleKeyDown}
    >
      <span className={styles.splitHandleGrip} aria-hidden="true" />
      <span className={styles.splitHandleLabel}>
        分割位置 {usedPercent}%{isDragging ? '(調整中)' : ''}
      </span>
    </div>
  );
}
