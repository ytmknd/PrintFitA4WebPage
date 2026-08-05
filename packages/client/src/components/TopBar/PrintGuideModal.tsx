import React from 'react';
import { pdfUrl } from '../../api/client';
import { Modal } from '../common/Modal';
import styles from './HtmlInputModal.module.css';

export function PrintGuideModal({ jobId, onClose }: { jobId: string; onClose: () => void }): React.ReactElement {
  const openPdf = (): void => {
    window.open(pdfUrl(jobId), '_blank', 'noopener');
    onClose();
  };

  return (
    <Modal title="印刷前の推奨設定" onClose={onClose}>
      <div>
        <p>
          「印刷」を押すと生成済みのPDFを新しいタブで開きます。お使いのブラウザの印刷ダイアログでは、
          以下の設定を推奨します(このアプリ側の余白・倍率とブラウザ側の余白・倍率が二重に適用されるのを防ぐためです)。
        </p>
        <ul>
          <li>用紙サイズ: A4</li>
          <li>倍率: 100%</li>
          <li>余白: 「なし」(このアプリで指定した余白がPDF内に既に反映されています)</li>
          <li>背景のグラフィック: オン</li>
          <li>ブラウザ標準のヘッダーとフッター: オフ</li>
        </ul>
        <p className={styles.note}>この処理はすべてローカルPC上で実行され、外部へは送信されません。</p>
        <div className={styles.footer}>
          <button type="button" className={styles.cancel} onClick={onClose}>
            キャンセル
          </button>
          <button type="button" className={styles.submit} onClick={openPdf}>
            PDFを開いて印刷する
          </button>
        </div>
      </div>
    </Modal>
  );
}
