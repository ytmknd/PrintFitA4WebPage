import React, { useState } from 'react';
import { useJob } from '../../state/JobContext';
import { Modal } from '../common/Modal';
import styles from './HtmlInputModal.module.css';

export function HtmlInputModal({ onClose }: { onClose: () => void }): React.ReactElement {
  const { submitHtml } = useJob();
  const [html, setHtml] = useState('');

  const handleSubmit = (e: React.FormEvent): void => {
    e.preventDefault();
    if (!html.trim()) return;
    void submitHtml(html);
    onClose();
  };

  return (
    <Modal title="HTMLを直接貼り付け" onClose={onClose}>
      <form onSubmit={handleSubmit}>
        <p className={styles.note}>
          HTMLソースを貼り付けてA4プレビューを生成します。この内容は明示的に保存操作をしない限り、
          サーバー上に永続的には保存されません。
        </p>
        <label htmlFor="pf-html-textarea" className={styles.label}>
          HTMLソース
        </label>
        <textarea
          id="pf-html-textarea"
          className={styles.textarea}
          value={html}
          onChange={(e) => setHtml(e.target.value)}
          rows={14}
          placeholder="<html>...</html>"
        />
        <div className={styles.footer}>
          <button type="button" className={styles.cancel} onClick={onClose}>
            キャンセル
          </button>
          <button type="submit" className={styles.submit} disabled={!html.trim()}>
            読み込む
          </button>
        </div>
      </form>
    </Modal>
  );
}
