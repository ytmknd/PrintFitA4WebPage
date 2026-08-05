import dns from 'node:dns/promises';
import ipaddr from 'ipaddr.js';

/**
 * SSRF対策。§8の要件に基づき、以下を禁止する。
 * - http/https以外のスキーム
 * - localhost / ループバック / プライベートIP / リンクローカル / メタデータサービス
 * - IPv4を埋め込んだIPv6表現 (unicast以外のレンジをすべて拒否することで包含)
 * - 許可リスト外のポート
 * - DNS解決後に内部IPを指すホスト名
 *
 * 制限事項: PlaywrightはTCP接続レベルのフックを提供しないため、本モジュールでの検証と
 * 実際のブラウザ接続の間にはDNS再解決によるTOCTOU(DNSリバインディング)の理論的な余地が残る。
 * これを完全に防ぐには接続を独自プロキシ経由に強制する必要があり、将来課題としてREADMEに記載する。
 */

export class SsrfBlockedError extends Error {
  constructor(
    public readonly reasonCode: string,
    message: string,
  ) {
    super(message);
    this.name = 'SsrfBlockedError';
  }
}

const ALLOWED_SCHEMES = new Set(['http:', 'https:']);

/** ローカル開発サーバー等でよく使われるポートのみ許可する(既定は80/443)。必要に応じて拡張可能 */
const ALLOWED_PORTS = new Set([80, 443, 3000, 3001, 4000, 5000, 5173, 8000, 8080, 8443, 8888, 9000]);

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata',
]);

export interface SsrfCheckResult {
  url: URL;
  resolvedAddresses: string[];
}

/** URLを正規化してパースする。認証情報(userinfo)を含むURLは拒否する */
export function normalizeUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new SsrfBlockedError('invalid_url', 'URLの形式が正しくありません');
  }
  if (url.username || url.password) {
    throw new SsrfBlockedError('userinfo_not_allowed', 'URLに認証情報を含めることはできません');
  }
  return url;
}

/**
 * 結合テスト専用の抜け穴。環境変数 `PRINTFIT_TEST_ALLOW_HOSTS`(カンマ区切りホスト名)に
 * 一致するホストのみ、localhost/ループバック/プライベートIP判定をスキップする。
 * 本番運用でこの変数を設定することは想定していない(READMEにも記載しない内部テスト用フラグ)。
 * 結合テストでは、実際のネットワーク越しにローカルの結合テスト用サーバーへ到達させる必要があり、
 * かつ本物のSSRF対策(localhost/private IPのブロック)がそのままでは自己矛盾するため導入している。
 */
export function isTestAllowlistedHost(hostname: string): boolean {
  const raw = process.env.PRINTFIT_TEST_ALLOW_HOSTS;
  if (!raw) return false;
  return raw
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .includes(hostname.toLowerCase());
}

/** スキーム・ホスト名・ポートの静的チェック(DNS解決前) */
export function checkSchemeHostPort(url: URL): void {
  if (!ALLOWED_SCHEMES.has(url.protocol)) {
    throw new SsrfBlockedError('scheme_not_allowed', `対応していないスキームです: ${url.protocol}`);
  }
  const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  const testAllowed = isTestAllowlistedHost(hostname);

  if (!testAllowed) {
    if (BLOCKED_HOSTNAMES.has(hostname)) {
      throw new SsrfBlockedError('blocked_host', 'localhost等の内部ホストへのアクセスは禁止されています');
    }
    if (hostname.endsWith('.local') || hostname.endsWith('.internal')) {
      throw new SsrfBlockedError('blocked_host', '内部ドメインへのアクセスは禁止されています');
    }
  }
  if (url.port) {
    const port = Number(url.port);
    if (!ALLOWED_PORTS.has(port)) {
      throw new SsrfBlockedError('port_not_allowed', `許可されていないポート番号です: ${port}`);
    }
  }
  // ホスト名が直接IPリテラルの場合はここで判定する
  if (!testAllowed && ipaddr.isValid(hostname)) {
    if (isBlockedIpAddress(hostname)) {
      throw new SsrfBlockedError('blocked_ip', `内部/予約IPアドレスへのアクセスは禁止されています: ${hostname}`);
    }
  }
}

/**
 * IPアドレス1つが「公開ユニキャスト」以外(ループバック/プライベート/リンクローカル/
 * マルチキャスト/予約/CGNAT/IPv4マップ等)であれば true を返す。
 * IPv4埋め込みIPv6(::ffff:.. / 6to4 / teredo / NAT64)はunicast以外のレンジに分類されるため、
 * 「unicastのみ許可」という単純な方針で包括的に遮断できる。
 */
export function isBlockedIpAddress(address: string): boolean {
  let addr: ipaddr.IPv4 | ipaddr.IPv6;
  try {
    addr = ipaddr.parse(address);
  } catch {
    return true;
  }
  const range = addr.range();
  return range !== 'unicast';
}

/**
 * ホスト名をDNS解決し、解決された全アドレスが公開IPであることを確認する。
 * 1つでも内部/予約アドレスが含まれる場合はホスト全体を拒否する(fail-closed)。
 * IPリテラルの場合は解決不要でそのまま検証する。
 */
export async function resolveAndValidate(url: URL): Promise<SsrfCheckResult> {
  checkSchemeHostPort(url);
  const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');

  if (ipaddr.isValid(hostname)) {
    return { url, resolvedAddresses: [hostname] };
  }

  let records: { address: string }[];
  try {
    records = await dns.lookup(hostname, { all: true, verbatim: true });
  } catch {
    throw new SsrfBlockedError('dns_resolution_failed', `DNS解決に失敗しました: ${hostname}`);
  }

  if (records.length === 0) {
    throw new SsrfBlockedError('dns_resolution_failed', `DNS解決に失敗しました: ${hostname}`);
  }

  const blocked = isTestAllowlistedHost(hostname) ? [] : records.filter((r) => isBlockedIpAddress(r.address));
  if (blocked.length > 0) {
    throw new SsrfBlockedError(
      'dns_resolved_to_internal_ip',
      `ホスト名が内部/予約IPアドレスに解決されました: ${hostname} -> ${blocked
        .map((b) => b.address)
        .join(', ')}`,
    );
  }

  return { url, resolvedAddresses: records.map((r) => r.address) };
}

/** URL文字列に対する検証のエントリポイント(正規化 + 静的チェック + DNS解決検証) */
export async function validateExternalUrl(raw: string): Promise<SsrfCheckResult> {
  const url = normalizeUrl(raw);
  return resolveAndValidate(url);
}
