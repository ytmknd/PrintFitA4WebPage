/// <reference lib="dom" />
import type { Page } from 'playwright';
import type { BlockKind, BlockRect } from './pagination.js';

/**
 * 分割位置探索の入力となるブロック要素の矩形情報をページから収集する。
 * ブラウザコンテキスト内で実行されるため、ここに書く関数は文字列化されてpage.evaluateへ渡る。
 *
 * 重要: div や section は「中身を持つコンテナ」と「それ自体が中身であるリーフ」を区別する。
 * 近年のサイトは意味を持つタグではなくdivの入れ子で組まれることが多く、divを候補から
 * 除外すると分割候補が全く見つからないページが出てしまう。一方でコンテナを
 * 「切ってはいけない要素」として扱うとページ全体が保護されて分割不能になるため、
 * コンテナは分割可能、リーフは分割不可(atomic)として扱う。
 */
export async function extractBlockRects(page: Page): Promise<BlockRect[]> {
  return page.evaluate(() => {
    const CONTAINER_TAGS = ['section', 'article', 'header', 'footer', 'nav', 'main', 'aside', 'div'];

    const kindForTag = (el: Element): string | null => {
      const tag = el.tagName.toLowerCase();
      if (/^h[1-6]$/.test(tag)) return 'heading';
      if (tag === 'p') return 'paragraph';
      if (tag === 'li') return 'list-item';
      if (tag === 'tr') return 'table-row';
      if (tag === 'img') return 'image';
      if (tag === 'figure') return 'figure';
      if (tag === 'pre') return 'code-block';
      if (tag === 'blockquote') return 'blockquote';
      if (CONTAINER_TAGS.includes(tag)) {
        // 要素の子を持たないものは、それ自体が描画対象のリーフ(背景ブロックやテキスト塊)。
        // 子を持つものはレイアウト用のコンテナとみなし、内部での分割を許可する。
        return el.children.length === 0 ? 'block' : 'section';
      }
      return null;
    };

    const selector =
      'h1,h2,h3,h4,h5,h6,p,li,tr,img,figure,pre,blockquote,section,article,header,footer,nav,main,aside,div';
    const MAX_ELEMENTS = 5000; // 走査上限(パフォーマンス保護)
    const elements = Array.from(document.querySelectorAll(selector)).slice(0, MAX_ELEMENTS);
    const results: { top: number; bottom: number; kind: string; atomic?: boolean }[] = [];

    for (const el of elements) {
      const kind = kindForTag(el);
      if (!kind) continue;
      const rect = el.getBoundingClientRect();
      if (rect.height <= 0 && rect.width <= 0) continue;
      const top = rect.top + window.scrollY;
      const bottom = rect.bottom + window.scrollY;
      if (bottom <= top) continue;

      // 背景画像を持つ要素(キービジュアル等)は、タグとしてはコンテナでも
      // 途中で切ると絵柄が分断されて見た目が壊れるため分割不可として扱う。
      let atomic: boolean | undefined;
      if (kind === 'section') {
        const cs = window.getComputedStyle(el);
        if (cs.backgroundImage && cs.backgroundImage !== 'none') atomic = true;
      }

      results.push(atomic === undefined ? { top, bottom, kind } : { top, bottom, kind, atomic });
    }

    return results;
  }) as Promise<BlockRect[]>;
}

export interface LowResImageRect {
  top: number;
  bottom: number;
  effectiveDpi: number;
}

const LOW_RES_DPI_THRESHOLD = 110;

/**
 * 表示サイズに対して画像本来の解像度(naturalWidth/Height)が不足している<img>を検出する。
 * 実効DPI = naturalWidth / (表示幅CSSpx / 96) で概算し、しきい値を下回るものを低解像度とみなす。
 */
export async function extractLowResImageRects(page: Page): Promise<LowResImageRect[]> {
  return page.evaluate((threshold) => {
    const results: { top: number; bottom: number; effectiveDpi: number }[] = [];
    document.querySelectorAll('img').forEach((img) => {
      const rect = img.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      if (!img.naturalWidth || !img.naturalHeight) return;
      const effectiveDpi = img.naturalWidth / (rect.width / 96);
      if (effectiveDpi < threshold) {
        results.push({
          top: rect.top + window.scrollY,
          bottom: rect.bottom + window.scrollY,
          effectiveDpi: Math.round(effectiveDpi),
        });
      }
    });
    return results;
  }, LOW_RES_DPI_THRESHOLD) as Promise<LowResImageRect[]>;
}

export type { BlockKind, BlockRect };
