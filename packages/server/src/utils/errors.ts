import { SsrfBlockedError } from '../security/ssrf.js';
import { PageTooLongError, NavigationTimeoutError, NavigationFailedError } from '../render/navigate.js';
import { TooManyPagesError } from '../render/wysiwygMode.js';
import { JobNotFoundError } from '../jobs/types.js';

export class ProcessingTimeoutError extends Error {
  readonly code = 'processing_timeout';
  constructor() {
    super('処理時間が上限を超えました');
  }
}

export interface UserFacingError {
  code: string;
  message: string;
  httpStatus: number;
}

const SSRF_MESSAGES: Record<string, string> = {
  invalid_url: 'URLの形式が正しくありません。http:// または https:// で始まるURLを入力してください。',
  userinfo_not_allowed: 'URLに認証情報を含めることはできません。',
  scheme_not_allowed: 'http/https以外のURLは読み込めません。',
  blocked_host: 'localhostや内部ネットワーク上のホストへはアクセスできません。',
  port_not_allowed: '指定されたポート番号へのアクセスは許可されていません。',
  blocked_ip: '内部/予約IPアドレスへはアクセスできません。',
  dns_resolution_failed: 'DNS解決に失敗しました。URLのスペルを確認してください。',
  dns_resolved_to_internal_ip: 'このURLは内部ネットワークのアドレスを指しているため読み込めません。',
};

/**
 * §12 エラー処理: 技術的なエラー詳細は開発者向けログのみへ出力し、
 * 利用者向けには安全で分かりやすい日本語メッセージへ変換する。
 */
export function toUserFacingError(err: unknown): UserFacingError {
  if (err instanceof SsrfBlockedError) {
    return {
      code: `ssrf_${err.reasonCode}`,
      message: SSRF_MESSAGES[err.reasonCode] ?? '安全のためこのURLへはアクセスできません。',
      httpStatus: 400,
    };
  }
  if (err instanceof PageTooLongError) {
    return {
      code: 'page_too_long',
      message: 'ページが長すぎるため処理できませんでした。対象範囲を絞るか、設定の上限を見直してください。',
      httpStatus: 422,
    };
  }
  if (err instanceof TooManyPagesError) {
    return {
      code: 'too_many_pages',
      message: `ページ数が上限(${err.limit}ページ)を超えました。除外ページを設定するか上限を見直してください。`,
      httpStatus: 422,
    };
  }
  if (err instanceof NavigationTimeoutError) {
    return {
      code: 'navigation_timeout',
      message: '読み込みがタイムアウトしました。タイムアウト時間を延長するか、時間をおいて再試行してください。',
      httpStatus: 504,
    };
  }
  if (err instanceof NavigationFailedError) {
    const map: Record<string, string> = {
      ssl_error: 'SSL/TLS証明書の検証に失敗しました。対象サイトの証明書に問題がある可能性があります。',
      dns_error: 'DNS解決に失敗しました。URLのスペルを確認してください。',
      connection_refused: 'サーバーに接続できませんでした。URLやネットワーク状況を確認してください。',
      navigation_failed: 'ページの読み込みに失敗しました。URLを確認するか、時間をおいて再試行してください。',
      blocked_by_security_policy:
        '安全のためこのURL(またはページ内で参照されているリソース)へのアクセスはブロックされました。' +
        '内部ネットワークのアドレスや許可されていないポートを指定していないかご確認ください。',
    };
    return {
      code: err.code,
      message: map[err.code] ?? 'ページの読み込みに失敗しました。',
      httpStatus: 502,
    };
  }
  if (err instanceof ProcessingTimeoutError) {
    return {
      code: 'processing_timeout',
      message: '処理時間が上限を超えたため中断しました。ページ範囲を絞るか、最大処理時間の設定を見直してください。',
      httpStatus: 504,
    };
  }
  if (err instanceof JobNotFoundError) {
    return {
      code: 'job_not_found',
      message: '指定されたジョブが見つかりません。すでに削除されたか、有効期限が切れている可能性があります。',
      httpStatus: 404,
    };
  }
  if (err instanceof Error && err.message.includes('印刷可能領域')) {
    return {
      code: 'invalid_page_settings',
      message: '余白の設定が用紙サイズを超えているため、印刷可能領域を確保できません。余白を見直してください。',
      httpStatus: 400,
    };
  }

  return {
    code: 'internal_error',
    message: '処理中に問題が発生しました。時間をおいて再試行するか、設定を見直してください。',
    httpStatus: 500,
  };
}
