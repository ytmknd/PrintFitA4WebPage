import { describe, expect, it } from 'vitest';
import {
  computeSplitPositions,
  computeSplitPositionsWithManualPrefix,
  findOversizedBlocks,
  findSplitCandidates,
  splitsThroughBlock,
  type BlockRect,
} from './pagination.js';

describe('findSplitCandidates', () => {
  it('大きな余白の直後を最優先(priority 0)の候補として検出する', () => {
    const blocks: BlockRect[] = [
      { top: 0, bottom: 100, kind: 'paragraph' },
      { top: 140, bottom: 240, kind: 'paragraph' }, // 40pxの大きな隙間
    ];
    const candidates = findSplitCandidates(blocks, 240);
    const gap = candidates.find((c) => c.y === 100);
    expect(gap?.priority).toBe(0);
  });

  it('見出しの直前は高い優先度、直後は低い優先度(孤立見出しの回避)になる', () => {
    const blocks: BlockRect[] = [
      { top: 0, bottom: 100, kind: 'paragraph' },
      { top: 105, bottom: 200, kind: 'heading' }, // 5pxの小さい隙間
      { top: 200, bottom: 800, kind: 'paragraph' }, // 見出しに続く本文
    ];
    const candidates = findSplitCandidates(blocks, 800);
    expect(candidates.find((c) => c.y === 105)?.priority).toBe(2); // 見出しの直前
    // 見出しの直後は「段落の開始位置」でもあるが、孤立見出しを避けるペナルティが優先される
    expect(candidates.find((c) => c.y === 200)?.priority).toBe(9);
  });

  it('描画結果由来の空白帯が与えられた場合はその境界を最優先候補にする', () => {
    const blocks: BlockRect[] = [{ top: 0, bottom: 1000, kind: 'section' }];
    const candidates = findSplitCandidates(blocks, 1000, [
      { start: 400, end: 500, height: 100 },
    ]);
    expect(candidates.find((c) => c.y === 400)?.priority).toBe(0);
    expect(candidates.find((c) => c.y === 500)?.priority).toBe(0);
  });

  it('先頭(0)と末尾(contentHeightPx)は常に候補に含まれる', () => {
    const candidates = findSplitCandidates([], 500);
    expect(candidates.map((c) => c.y)).toEqual([0, 500]);
  });

  it('ページ全体を覆うコンテナがあっても中間の候補が失われない(回帰テスト)', () => {
    // main等のラッパーがページ全体を覆っていると、実装によっては中間の分割候補が
    // すべてドキュメント末尾に潰れ、1ページ目の大半が空白になる不具合が起きていた。
    const blocks: BlockRect[] = [
      { top: 0, bottom: 3000, kind: 'section' }, // main相当のラッパー
      { top: 100, bottom: 500, kind: 'paragraph' },
      { top: 600, bottom: 1400, kind: 'paragraph' },
      { top: 1500, bottom: 2900, kind: 'paragraph' },
    ];
    const candidates = findSplitCandidates(blocks, 3000);
    const midCandidates = candidates.filter((c) => c.y > 500 && c.y < 2000);
    expect(midCandidates.length).toBeGreaterThan(0);
  });
});

describe('computeSplitPositions', () => {
  it('コンテンツが印刷可能領域に収まる場合は分割しない', () => {
    expect(computeSplitPositions(500, 1000, [])).toEqual([]);
  });

  it('ブロックがない場合は指定高さで機械的に分割する', () => {
    const splits = computeSplitPositions(2500, 1000, []);
    expect(splits).toEqual([1000, 2000]);
  });

  it('段落境界がウィンドウ内にあれば、そこで分割してブロック途中を避ける', () => {
    const blocks: BlockRect[] = [
      { top: 0, bottom: 950, kind: 'paragraph' },
      { top: 950, bottom: 1200, kind: 'paragraph' },
    ];
    // idealNext=1000, windowはprintable*0.35=350なので650〜1000の範囲を探索し、950の境界が見つかる
    const splits = computeSplitPositions(1200, 1000, blocks);
    expect(splits).toEqual([950]);
  });

  it('ページ全体を覆うコンテナがあっても、ページを埋めきる位置で分割する(回帰テスト)', () => {
    // 実サイト(main が全体を覆う構成)で1ページ目の大半が空白になっていた不具合の回帰テスト。
    const blocks: BlockRect[] = [
      { top: 0, bottom: 3000, kind: 'section' }, // main相当のラッパー
      { top: 70, bottom: 570, kind: 'section', atomic: true }, // 背景画像を持つキービジュアル
      { top: 640, bottom: 1000, kind: 'paragraph' },
      { top: 1100, bottom: 1500, kind: 'paragraph' },
      { top: 1600, bottom: 2900, kind: 'paragraph' },
    ];
    const splits = computeSplitPositions(3000, 1800, blocks);
    // 1ページ目が極端に短くならない(ページの半分以上が使われる)こと
    expect(splits[0]).toBeGreaterThan(900);
    // 全体が2ページに収まること
    expect(splits).toHaveLength(1);
  });

  it('背景画像を持つ要素(atomic)の内部では分割しない', () => {
    const blocks: BlockRect[] = [
      { top: 0, bottom: 1200, kind: 'section', atomic: true }, // キービジュアル相当
      { top: 1200, bottom: 2500, kind: 'paragraph' },
    ];
    const splits = computeSplitPositions(2500, 1500, blocks);
    for (const y of splits) {
      expect(splitsThroughBlock(y, blocks[0]!)).toBe(false);
    }
  });

  it('見出し直前を段落直前より優先する', () => {
    const blocks: BlockRect[] = [
      { top: 0, bottom: 900, kind: 'paragraph' },
      { top: 900, bottom: 920, kind: 'paragraph' }, // 920で終わる段落境界(priority 3)
      { top: 920, bottom: 950, kind: 'heading' }, // heading直前(920, priority 2)
      { top: 950, bottom: 1300, kind: 'paragraph' },
    ];
    const splits = computeSplitPositions(1300, 1000, blocks);
    expect(splits[0]).toBe(920);
  });

  it('分割位置はどのブロックの内部も通らない(機械的切断が不要な場合)', () => {
    const blocks: BlockRect[] = [
      { top: 0, bottom: 300, kind: 'paragraph' },
      { top: 320, bottom: 600, kind: 'paragraph' },
      { top: 620, bottom: 1400, kind: 'paragraph' },
      { top: 1420, bottom: 1800, kind: 'paragraph' },
    ];
    const splits = computeSplitPositions(1800, 1000, blocks);
    for (const y of splits) {
      for (const b of blocks) {
        expect(splitsThroughBlock(y, b)).toBe(false);
      }
    }
  });

  it('必ず前進する(無限ループにならない)', () => {
    const blocks: BlockRect[] = [{ top: 0, bottom: 100000, kind: 'block' }];
    const splits = computeSplitPositions(100000, 1000, blocks);
    expect(splits.length).toBeGreaterThan(0);
    expect(splits[splits.length - 1]).toBeLessThan(100000);
  });

  it('printableHeightPxが0以下だとエラーを投げる', () => {
    expect(() => computeSplitPositions(1000, 0, [])).toThrow();
  });
});

describe('ページ数上限の判定材料', () => {
  it('非常に長いコンテンツは多数の分割位置(ページ数-1)を生成し、上限判定に使用できる', () => {
    const contentHeightPx = 150_000;
    const printableHeightPx = 1000;
    const splits = computeSplitPositions(contentHeightPx, printableHeightPx, []);
    const pageCount = splits.length + 1;
    expect(pageCount).toBeGreaterThan(100);
    // ジョブ側ではこの pageCount が renderingSettings.maxPages を超えると TooManyPagesError を投げる
  });

  it('短いコンテンツはページ数が1のままである', () => {
    const splits = computeSplitPositions(500, 1000, []);
    expect(splits.length + 1).toBe(1);
  });
});

describe('computeSplitPositionsWithManualPrefix (ドラッグ調整)', () => {
  const blocks: BlockRect[] = [];

  it('手動指定が無い場合は自動計算と同じ結果になる', () => {
    expect(computeSplitPositionsWithManualPrefix(5000, 1000, blocks, [])).toEqual(
      computeSplitPositions(5000, 1000, blocks),
    );
  });

  it('手動指定した位置を尊重し、その後ろは自動計算で続きを求める', () => {
    const splits = computeSplitPositionsWithManualPrefix(5000, 1000, blocks, [700]);
    expect(splits[0]).toBe(700);
    // 700以降は1000刻みで自動継続する
    expect(splits.slice(1)).toEqual([1700, 2700, 3700, 4700]);
  });

  it('複数の手動指定を昇順で尊重する', () => {
    const splits = computeSplitPositionsWithManualPrefix(5000, 1000, blocks, [700, 1500]);
    expect(splits.slice(0, 2)).toEqual([700, 1500]);
  });

  it('順序が入れ替わって渡されても昇順に正規化する', () => {
    const splits = computeSplitPositionsWithManualPrefix(5000, 1000, blocks, [1500, 700]);
    expect(splits.slice(0, 2)).toEqual([700, 1500]);
  });

  it('印刷可能領域に収まらない手動指定以降は破棄して自動計算へ切り替える', () => {
    // 2番目の指定(2600)は直前(700)から1900px離れており1ページに収まらない
    const splits = computeSplitPositionsWithManualPrefix(5000, 1000, blocks, [700, 2600]);
    expect(splits[0]).toBe(700);
    expect(splits).not.toContain(2600);
    for (let i = 1; i < splits.length; i += 1) {
      expect(splits[i]! - splits[i - 1]!).toBeLessThanOrEqual(1000);
    }
  });

  it('範囲外(0以下・全高以上)の指定は無視する', () => {
    const splits = computeSplitPositionsWithManualPrefix(5000, 1000, blocks, [0, 9999]);
    expect(splits).toEqual(computeSplitPositions(5000, 1000, blocks));
  });

  it('どのページも印刷可能領域を超えない', () => {
    const splits = computeSplitPositionsWithManualPrefix(5000, 1000, blocks, [300, 900]);
    const marks = [0, ...splits, 5000];
    for (let i = 1; i < marks.length; i += 1) {
      expect(marks[i]! - marks[i - 1]!).toBeLessThanOrEqual(1000 + 1e-9);
    }
  });
});

describe('findOversizedBlocks', () => {
  it('印刷可能領域より高い要素を検出する', () => {
    const blocks: BlockRect[] = [
      { top: 0, bottom: 500, kind: 'image' },
      { top: 500, bottom: 2500, kind: 'figure' },
    ];
    const oversized = findOversizedBlocks(blocks, 1000);
    expect(oversized).toHaveLength(1);
    expect(oversized[0]?.kind).toBe('figure');
  });

  it('入れ子で包含されるオーバーサイズ要素は最も外側のみを代表として残す', () => {
    const blocks: BlockRect[] = [
      { top: 0, bottom: 3000, kind: 'block' }, // body相当のラッパー
      { top: 100, bottom: 2900, kind: 'block' }, // main相当のラッパー(bodyに完全に包含される)
      { top: 200, bottom: 2000, kind: 'section' }, // 内側のセクション(mainに完全に包含される)
      { top: 3200, bottom: 4400, kind: 'figure' }, // ラッパーの範囲外にある独立したオーバーサイズ要素
    ];
    const oversized = findOversizedBlocks(blocks, 1000);
    expect(oversized).toHaveLength(2);
    expect(oversized.some((b) => b.top === 0 && b.bottom === 3000)).toBe(true);
    expect(oversized.some((b) => b.top === 3200 && b.bottom === 4400)).toBe(true);
  });
});

describe('splitsThroughBlock', () => {
  it('分割位置がブロック範囲内なら true', () => {
    expect(splitsThroughBlock(150, { top: 100, bottom: 200, kind: 'paragraph' })).toBe(true);
  });
  it('分割位置がブロック境界ちょうどなら false', () => {
    expect(splitsThroughBlock(200, { top: 100, bottom: 200, kind: 'paragraph' })).toBe(false);
  });
});
