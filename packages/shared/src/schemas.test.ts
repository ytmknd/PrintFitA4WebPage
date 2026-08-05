import { describe, expect, it } from 'vitest';
import {
  CreateJobRequestSchema,
  PageSettingsSchema,
  RenderingSettingsSchema,
  SourceInputSchema,
} from './schemas.js';
import { HARD_MAX_PAGES } from './constants.js';

describe('SourceInputSchema (URL検証)', () => {
  it('http/https URLを受け付ける', () => {
    expect(() => SourceInputSchema.parse({ type: 'url', url: 'https://example.com/' })).not.toThrow();
  });

  it('不正な形式のURLは拒否する', () => {
    expect(() => SourceInputSchema.parse({ type: 'url', url: 'not-a-url' })).toThrow();
  });

  it('HTML直接入力を受け付ける', () => {
    expect(() => SourceInputSchema.parse({ type: 'html', html: '<p>hello</p>' })).not.toThrow();
  });

  it('空のHTMLは拒否する', () => {
    expect(() => SourceInputSchema.parse({ type: 'html', html: '' })).toThrow();
  });

  it('未知のtypeは拒否する', () => {
    expect(() => SourceInputSchema.parse({ type: 'ftp', url: 'ftp://example.com' })).toThrow();
  });
});

describe('PageSettingsSchema (設定値検証)', () => {
  it('既定値で全フィールドが補完される', () => {
    const parsed = PageSettingsSchema.parse({});
    expect(parsed.orientation).toBe('portrait');
    expect(parsed.margins.top).toBe(10);
    expect(parsed.scalePercent).toBe(100);
  });

  it('範囲外のscalePercentは拒否する', () => {
    expect(() => PageSettingsSchema.parse({ scalePercent: 1000 })).toThrow();
    expect(() => PageSettingsSchema.parse({ scalePercent: 0 })).toThrow();
  });

  it('範囲外の余白は拒否する', () => {
    expect(() => PageSettingsSchema.parse({ margins: { top: -5, right: 10, bottom: 10, left: 10 } })).toThrow();
  });

  it('imageQualityは30〜100の範囲に制限される', () => {
    expect(() => PageSettingsSchema.parse({ imageQuality: 10 })).toThrow();
    expect(() => PageSettingsSchema.parse({ imageQuality: 101 })).toThrow();
    expect(PageSettingsSchema.parse({ imageQuality: 85 }).imageQuality).toBe(85);
  });
});

describe('RenderingSettingsSchema (ページ数上限)', () => {
  it('既定のmaxPagesは100', () => {
    expect(RenderingSettingsSchema.parse({}).maxPages).toBe(100);
  });

  it('HARD_MAX_PAGESを超えるmaxPagesは拒否する', () => {
    expect(() => RenderingSettingsSchema.parse({ maxPages: HARD_MAX_PAGES + 1 })).toThrow();
  });

  it('0以下のmaxPagesは拒否する', () => {
    expect(() => RenderingSettingsSchema.parse({ maxPages: 0 })).toThrow();
  });

  it('viewportWidthPxは範囲外だと拒否する', () => {
    expect(() => RenderingSettingsSchema.parse({ viewportWidthPx: 10 })).toThrow();
    expect(() => RenderingSettingsSchema.parse({ viewportWidthPx: 99999 })).toThrow();
  });
});

describe('CreateJobRequestSchema', () => {
  it('sourceが必須で、settingsは省略可能', () => {
    const parsed = CreateJobRequestSchema.parse({ source: { type: 'url', url: 'https://example.com/' } });
    expect(parsed.source.type).toBe('url');
    expect(parsed.pageSettings).toBeUndefined();
  });

  it('sourceが無い場合は拒否する', () => {
    expect(() => CreateJobRequestSchema.parse({})).toThrow();
  });
});
