import { describe, expect, it, vi } from 'vitest';
import dns from 'node:dns/promises';
import {
  SsrfBlockedError,
  checkSchemeHostPort,
  isBlockedIpAddress,
  normalizeUrl,
  resolveAndValidate,
} from './ssrf.js';

vi.mock('node:dns/promises', () => ({
  default: { lookup: vi.fn() },
}));

describe('normalizeUrl', () => {
  it('正しいURLをパースする', () => {
    const url = normalizeUrl('https://example.com/path');
    expect(url.hostname).toBe('example.com');
  });

  it('不正な形式のURLは例外を投げる', () => {
    expect(() => normalizeUrl('not a url')).toThrow(SsrfBlockedError);
  });

  it('認証情報を含むURLは例外を投げる', () => {
    expect(() => normalizeUrl('https://user:pass@example.com/')).toThrow(SsrfBlockedError);
  });
});

describe('checkSchemeHostPort', () => {
  it('httpとhttpsは許可する', () => {
    expect(() => checkSchemeHostPort(new URL('http://example.com'))).not.toThrow();
    expect(() => checkSchemeHostPort(new URL('https://example.com'))).not.toThrow();
  });

  it('file:スキームは拒否する', () => {
    expect(() => checkSchemeHostPort(new URL('file:///etc/passwd'))).toThrow(SsrfBlockedError);
  });

  it('ftp:スキームは拒否する', () => {
    expect(() => checkSchemeHostPort(new URL('ftp://example.com/file'))).toThrow(SsrfBlockedError);
  });

  it('localhostは拒否する', () => {
    expect(() => checkSchemeHostPort(new URL('http://localhost/'))).toThrow(SsrfBlockedError);
  });

  it('.internalドメインは拒否する', () => {
    expect(() => checkSchemeHostPort(new URL('http://metadata.internal/'))).toThrow(SsrfBlockedError);
  });

  it('許可されていないポートは拒否する', () => {
    expect(() => checkSchemeHostPort(new URL('http://example.com:22/'))).toThrow(SsrfBlockedError);
  });

  it('許可リスト内のポートは許可する', () => {
    expect(() => checkSchemeHostPort(new URL('http://example.com:8080/'))).not.toThrow();
  });

  it('IPリテラルで直接プライベートIPを指定した場合は拒否する', () => {
    expect(() => checkSchemeHostPort(new URL('http://192.168.1.1/'))).toThrow(SsrfBlockedError);
  });
});

describe('isBlockedIpAddress', () => {
  it('公開IPv4アドレスはブロックしない', () => {
    expect(isBlockedIpAddress('8.8.8.8')).toBe(false);
  });

  it('ループバックアドレスをブロックする', () => {
    expect(isBlockedIpAddress('127.0.0.1')).toBe(true);
  });

  it('プライベートIPv4アドレス(10.0.0.0/8)をブロックする', () => {
    expect(isBlockedIpAddress('10.1.2.3')).toBe(true);
  });

  it('プライベートIPv4アドレス(172.16.0.0/12)をブロックする', () => {
    expect(isBlockedIpAddress('172.16.5.5')).toBe(true);
  });

  it('プライベートIPv4アドレス(192.168.0.0/16)をブロックする', () => {
    expect(isBlockedIpAddress('192.168.0.1')).toBe(true);
  });

  it('リンクローカルアドレス(クラウドメタデータ169.254.169.254を含む)をブロックする', () => {
    expect(isBlockedIpAddress('169.254.169.254')).toBe(true);
  });

  it('CGNATアドレス(100.64.0.0/10)をブロックする', () => {
    expect(isBlockedIpAddress('100.64.0.1')).toBe(true);
  });

  it('IPv6ループバック(::1)をブロックする', () => {
    expect(isBlockedIpAddress('::1')).toBe(true);
  });

  it('IPv4射影IPv6アドレス(::ffff:127.0.0.1)をブロックする', () => {
    expect(isBlockedIpAddress('::ffff:127.0.0.1')).toBe(true);
  });

  it('IPv6ユニークローカルアドレス(fc00::/7)をブロックする', () => {
    expect(isBlockedIpAddress('fd00::1')).toBe(true);
  });

  it('公開IPv6アドレスはブロックしない', () => {
    expect(isBlockedIpAddress('2001:4860:4860::8888')).toBe(false);
  });

  it('不正な文字列はfail-closedでブロックする', () => {
    expect(isBlockedIpAddress('not-an-ip')).toBe(true);
  });
});

describe('resolveAndValidate', () => {
  it('DNSが内部IPへ解決される場合は拒否する', async () => {
    vi.mocked(dns.lookup).mockResolvedValueOnce([{ address: '127.0.0.1', family: 4 }] as never);
    await expect(resolveAndValidate(new URL('http://internal.example.com/'))).rejects.toThrow(
      SsrfBlockedError,
    );
  });

  it('DNSが公開IPへ解決される場合は許可する', async () => {
    vi.mocked(dns.lookup).mockResolvedValueOnce([{ address: '93.184.216.34', family: 4 }] as never);
    const result = await resolveAndValidate(new URL('http://public.example.com/'));
    expect(result.resolvedAddresses).toContain('93.184.216.34');
  });
});
