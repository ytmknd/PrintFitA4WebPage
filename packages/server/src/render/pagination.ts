/**
 * §6.2 見たまま優先モードのページ分割アルゴリズム。
 *
 * 入力はブロック要素の矩形(DOM由来)と空白帯(描画結果由来)で、出力は分割位置(y座標, px)。
 * ブラウザに依存しない純粋関数のためユニットテスト可能。
 *
 * 基本的な考え方:
 *   1. 「切ってはいけない要素」(見出し・段落・画像・表の行など = atomic)を特定する。
 *   2. 全ての要素境界と空白帯の境界を分割候補として列挙し、atomic要素の内部を通る候補を除外する。
 *   3. 各ページについて、理想位置(印刷可能領域いっぱい)の手前から候補を探し、
 *      §6.2の優先順位に従って最良の位置を選ぶ。
 *
 * 実装上の注意: コンテナ要素(main / section / ラッパーdiv など)はページ全体を覆っていることが
 * 多い。これらを「切ってはいけない範囲」として扱うと候補が一切見つからなくなるため、
 * コンテナは分割可能として扱い、atomicな中身だけを保護する。
 */

export type BlockKind =
  | 'section'
  | 'heading'
  | 'paragraph'
  | 'list-item'
  | 'table-row'
  | 'image'
  | 'figure'
  | 'code-block'
  | 'blockquote'
  | 'block';

export interface BlockRect {
  top: number;
  bottom: number;
  kind: BlockKind;
  /**
   * 指定された場合、kindによる判定を上書きして「この要素の内部で分割してはならないか」を決める。
   * 例: 背景画像を持つキービジュアルは、タグとしてはコンテナでも途中で切ると見た目が壊れる。
   */
  atomic?: boolean;
}

export interface BlankBand {
  start: number;
  end: number;
  height: number;
}

export interface SplitCandidate {
  y: number;
  /** 優先度。数値が小さいほど分割位置として望ましい */
  priority: number;
}

/** 内部で分割してはいけない要素の種別(コンテナ以外の実体を持つ要素) */
const ATOMIC_KINDS = new Set<BlockKind>([
  'heading',
  'paragraph',
  'list-item',
  'table-row',
  'image',
  'figure',
  'code-block',
  'blockquote',
  'block',
]);

/** 要素の「直前」で分割する場合の優先度(§6.2の優先順位) */
const PRIORITY_BEFORE: Record<BlockKind, number> = {
  section: 1,
  heading: 2,
  paragraph: 3,
  'list-item': 4,
  'table-row': 5,
  image: 5,
  figure: 5,
  'code-block': 5,
  blockquote: 5,
  block: 6,
};

/** 要素の「直後」で分割する場合の優先度 */
const PRIORITY_AFTER: Record<BlockKind, number> = { ...PRIORITY_BEFORE };

/** これ以上の隙間はセクション間の余白とみなし、最優先の分割候補にする */
const LARGE_GAP_THRESHOLD_PX = 24;

/**
 * 見出しの直後で改ページすると、見出しだけがページ末尾に取り残される(孤立見出し)。
 * 見出しの下端からこの距離までに落ちる候補には強いペナルティを課して避ける。
 * 他の理由(段落の開始位置、空白帯など)で高い優先度が付いていても、
 * 孤立見出しは印刷物として明確に不自然なため、ペナルティを優先して上書きする。
 */
const ORPHAN_HEADING_GUARD_PX = 120;
const ORPHAN_HEADING_PRIORITY = 9;

export function isAtomicBlock(block: BlockRect): boolean {
  return block.atomic ?? ATOMIC_KINDS.has(block.kind);
}

/**
 * ブロックが覆っていない区間(=DOM上の隙間)を求める。
 * 実描画由来の空白帯が得られない場合のフォールバックとして、最優先候補の検出に使う。
 */
function findUncoveredGaps(blocks: BlockRect[], contentHeightPx: number): BlankBand[] {
  if (blocks.length === 0) return [];
  const sorted = [...blocks].sort((a, b) => a.top - b.top);
  const gaps: BlankBand[] = [];
  let coveredUntil = 0;

  for (const block of sorted) {
    if (block.top > coveredUntil) {
      gaps.push({ start: coveredUntil, end: block.top, height: block.top - coveredUntil });
    }
    coveredUntil = Math.max(coveredUntil, block.bottom);
  }
  if (coveredUntil < contentHeightPx) {
    gaps.push({
      start: coveredUntil,
      end: contentHeightPx,
      height: contentHeightPx - coveredUntil,
    });
  }
  return gaps.filter((g) => g.height >= LARGE_GAP_THRESHOLD_PX);
}

/**
 * 分割候補を列挙する。空白帯の境界を最優先(priority 0)とし、
 * 各要素の上端・下端を種別に応じた優先度で候補に加える。
 */
export function findSplitCandidates(
  blocks: BlockRect[],
  contentHeightPx: number,
  blankBands: BlankBand[] = [],
): SplitCandidate[] {
  const candidates = new Map<number, number>();

  const upsert = (y: number, priority: number): void => {
    if (y < 0 || y > contentHeightPx) return;
    const existing = candidates.get(y);
    if (existing === undefined || priority < existing) candidates.set(y, priority);
  };

  upsert(0, 0);
  upsert(contentHeightPx, 0);

  const bands = blankBands.length > 0 ? blankBands : findUncoveredGaps(blocks, contentHeightPx);
  for (const band of bands) {
    if (band.height < LARGE_GAP_THRESHOLD_PX) continue;
    upsert(band.start, 0);
    upsert(band.end, 0);
  }

  for (const block of blocks) {
    upsert(block.top, PRIORITY_BEFORE[block.kind]);
    upsert(block.bottom, PRIORITY_AFTER[block.kind]);
  }

  // 孤立見出しの回避は他の優先度より強い制約のため、最後にペナルティとして上書きする
  for (const block of blocks) {
    if (block.kind !== 'heading') continue;
    const guardEnd = block.bottom + ORPHAN_HEADING_GUARD_PX;
    for (const [y, priority] of candidates) {
      if (y >= block.bottom && y <= guardEnd && priority < ORPHAN_HEADING_PRIORITY) {
        candidates.set(y, ORPHAN_HEADING_PRIORITY);
      }
    }
  }

  return Array.from(candidates.entries())
    .map(([y, priority]) => ({ y, priority }))
    .sort((a, b) => a.y - b.y);
}

export interface ComputeSplitOptions {
  /** idealNextから遡って分割候補を探す許容範囲(印刷可能領域高さに対する割合, 既定0.35) */
  windowFraction?: number;
  /** 描画結果から検出した空白帯。指定するとDOM由来の隙間より優先して使う */
  blankBands?: BlankBand[];
  /** 計算を開始するy座標。手動調整された分割位置の続きを自動計算する場合に使う(既定0) */
  startY?: number;
}

/**
 * コンテンツ全体を印刷可能領域の高さごとに分割するy座標の配列を返す(0とcontentHeightPxは含まない)。
 * 各カット位置は、atomicな要素の途中を避けつつ、§6.2の優先順位に従って選択される。
 */
export function computeSplitPositions(
  contentHeightPx: number,
  printableHeightPx: number,
  blocks: BlockRect[],
  options: ComputeSplitOptions = {},
): number[] {
  if (printableHeightPx <= 0) {
    throw new Error('印刷可能領域の高さが不正です');
  }
  const startY = Math.max(0, Math.min(options.startY ?? 0, contentHeightPx));
  if (contentHeightPx - startY <= printableHeightPx) {
    return [];
  }

  const windowFraction = options.windowFraction ?? 0.35;
  const allCandidates = findSplitCandidates(blocks, contentHeightPx, options.blankBands ?? []);

  // 「1ページに収まりうるのに途中で切ると壊れる」要素のみを保護対象とする。
  // 印刷可能領域より高い要素は、そもそも切らないと収まらないため保護対象から外す。
  const protectedBlocks = blocks.filter(
    (b) => isAtomicBlock(b) && b.bottom - b.top <= printableHeightPx,
  );

  const validCandidates = allCandidates.filter(
    (c) => !protectedBlocks.some((b) => c.y > b.top && c.y < b.bottom),
  );

  const splits: number[] = [];
  let cursor = startY;

  while (contentHeightPx - cursor > printableHeightPx) {
    const idealNext = cursor + printableHeightPx;
    const windowStart = Math.max(cursor, idealNext - printableHeightPx * windowFraction);

    const inRange = validCandidates.filter((c) => c.y > cursor && c.y <= idealNext);
    const inWindow = inRange.filter((c) => c.y >= windowStart);

    let chosen: number;
    if (inWindow.length > 0) {
      // 理想位置に近い候補群の中では、要素種別の優先度を最重視する
      // (多少ページの余りが増えても、見出しの直前など意味の切れ目で改ページする)。
      inWindow.sort((a, b) => a.priority - b.priority || b.y - a.y);
      chosen = inWindow[0]!.y;
    } else if (inRange.length > 0) {
      // ウィンドウ内に候補がない場合のフォールバック。ここで優先度を最重視すると、
      // 理想位置よりはるか手前の候補が選ばれ、ページの大半が空白のまま改ページされてしまう。
      // そのためページ充填率(idealNextへの近さ)を優先し、優先度は同着時の判定にのみ使う。
      inRange.sort((a, b) => b.y - a.y || a.priority - b.priority);
      chosen = inRange[0]!.y;
    } else {
      // 候補が全く無い場合(印刷可能領域より高い単一要素が埋めている場合)のみ機械的に切断する。
      chosen = idealNext;
    }

    if (chosen <= cursor) chosen = idealNext;

    splits.push(chosen);
    cursor = chosen;
  }

  return splits;
}

/**
 * プレビュー上でドラッグ調整された分割位置(先頭からの確定分)を尊重しつつ、
 * その後ろは自動計算で分割位置を求める。
 *
 * 手動位置のうち、昇順でない/印刷可能領域に収まらないものが現れた時点で以降は破棄し、
 * そこから自動計算へ切り替える(用紙設定の変更などで手動位置が無効になっても破綻しないため)。
 */
export function computeSplitPositionsWithManualPrefix(
  contentHeightPx: number,
  printableHeightPx: number,
  blocks: BlockRect[],
  manualPositions: number[],
  options: ComputeSplitOptions = {},
): number[] {
  const accepted: number[] = [];
  let cursor = 0;

  for (const y of [...manualPositions].sort((a, b) => a - b)) {
    if (y <= cursor || y >= contentHeightPx) continue;
    if (y - cursor > printableHeightPx) break; // 収まらない指定以降は自動計算へ委ねる
    accepted.push(y);
    cursor = y;
  }

  const rest = computeSplitPositions(contentHeightPx, printableHeightPx, blocks, {
    ...options,
    startY: cursor,
  });

  return [...accepted, ...rest];
}

/**
 * 印刷可能領域より高い「切ると壊れる」単一要素を検出する(縮小/分割/警告の判断用)。
 * main や section などのコンテナは分割して構わないため対象外とし、
 * さらに入れ子で包含される要素は最も外側のみを代表として残して警告の重複を防ぐ。
 */
export function findOversizedBlocks(blocks: BlockRect[], printableHeightPx: number): BlockRect[] {
  const oversized = blocks.filter(
    (b) => isAtomicBlock(b) && b.bottom - b.top > printableHeightPx,
  );
  const sorted = [...oversized].sort((a, b) => b.bottom - b.top - (a.bottom - a.top));

  const kept: BlockRect[] = [];
  for (const block of sorted) {
    const containedInKept = kept.some((k) => k.top <= block.top && k.bottom >= block.bottom);
    if (!containedInKept) kept.push(block);
  }
  return kept;
}

/** 分割位置がブロックの内部を通っているかどうかを判定する(警告表示用) */
export function splitsThroughBlock(splitY: number, block: BlockRect): boolean {
  return splitY > block.top && splitY < block.bottom;
}
