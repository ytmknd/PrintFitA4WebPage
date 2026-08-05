import { describe, expect, it } from 'vitest';
import { getA4SizeMm, getPrintableAreaMm, getPrintableAreaPx, mmToPx, pxToMm } from './units.js';
import { CSS_DPI } from './constants.js';

describe('mm/px 変換', () => {
  it('mmToPx: 96dpiで25.4mmは96px', () => {
    expect(mmToPx(25.4)).toBeCloseTo(96, 5);
  });

  it('pxToMm: 96dpiで96pxは25.4mm', () => {
    expect(pxToMm(96)).toBeCloseTo(25.4, 5);
  });

  it('mmToPx/pxToMmは可逆である', () => {
    const mm = 123.45;
    expect(pxToMm(mmToPx(mm, 150), 150)).toBeCloseTo(mm, 5);
  });

  it('dpiを変えると比例してpx値が変化する', () => {
    expect(mmToPx(25.4, 300)).toBeCloseTo(300, 5);
  });

  it('0mmは0pxになる', () => {
    expect(mmToPx(0)).toBe(0);
  });

  it('CSS_DPI定数は96である', () => {
    expect(CSS_DPI).toBe(96);
  });
});

describe('A4縦横切り替え', () => {
  it('portraitは210x297mm', () => {
    expect(getA4SizeMm('portrait')).toEqual({ widthMm: 210, heightMm: 297 });
  });

  it('landscapeは297x210mm(縦横が入れ替わる)', () => {
    expect(getA4SizeMm('landscape')).toEqual({ widthMm: 297, heightMm: 210 });
  });

  it('portraitとlandscapeで面積は変わらない', () => {
    const p = getA4SizeMm('portrait');
    const l = getA4SizeMm('landscape');
    expect(p.widthMm * p.heightMm).toBeCloseTo(l.widthMm * l.heightMm, 5);
  });
});

describe('余白計算', () => {
  const margins = { top: 10, right: 10, bottom: 10, left: 10 };

  it('印刷可能領域は用紙サイズから余白を引いたもの', () => {
    const area = getPrintableAreaMm('portrait', margins);
    expect(area).toEqual({ widthMm: 190, heightMm: 277 });
  });

  it('余白0の場合は用紙サイズと同じ', () => {
    const area = getPrintableAreaMm('portrait', { top: 0, right: 0, bottom: 0, left: 0 });
    expect(area).toEqual({ widthMm: 210, heightMm: 297 });
  });

  it('左右非対称の余白も正しく計算される', () => {
    const area = getPrintableAreaMm('portrait', { top: 5, right: 20, bottom: 15, left: 30 });
    expect(area.widthMm).toBeCloseTo(160, 5);
    expect(area.heightMm).toBeCloseTo(277, 5);
  });

  it('余白が用紙サイズを超える場合はエラーを投げる', () => {
    expect(() =>
      getPrintableAreaMm('portrait', { top: 200, right: 10, bottom: 200, left: 10 }),
    ).toThrow();
  });

  it('印刷可能領域pxはmm領域をdpi変換したものと一致する', () => {
    const px = getPrintableAreaPx('portrait', margins, 96);
    const mm = getPrintableAreaMm('portrait', margins);
    expect(px.widthPx).toBeCloseTo(mmToPx(mm.widthMm, 96), 5);
    expect(px.heightPx).toBeCloseTo(mmToPx(mm.heightMm, 96), 5);
  });
});
