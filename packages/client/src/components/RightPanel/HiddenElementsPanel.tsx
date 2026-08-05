import React, { useState } from 'react';
import { useJob } from '../../state/JobContext';
import styles from './RightPanel.module.css';

export function HiddenElementsPanel(): React.ReactElement {
  const { job, toggleHideElement, restoreHiddenElement } = useJob();
  const [selector, setSelector] = useState('');
  const [label, setLabel] = useState('');

  if (!job) {
    return <p className={styles.muted}>ジョブを読み込むと、不要な要素をCSSセレクタで指定して非表示にできます。</p>;
  }

  const handleAdd = (e: React.FormEvent): void => {
    e.preventDefault();
    if (!selector.trim()) return;
    void toggleHideElement(selector.trim(), label.trim() || undefined);
    setSelector('');
    setLabel('');
  };

  return (
    <div>
      <p className={styles.muted}>
        固定ヘッダー・Cookieバナー・広告・ナビゲーションなど不要な要素をCSSセレクタで指定して非表示にできます
        (対象ページ自体は変更されず、この設定は編集ルールとして保持されます)。クロスオリジンの制約により、
        現時点ではプレビュー画面をクリックして要素を選択する機能は未対応です。
      </p>
      <form onSubmit={handleAdd} className={styles.hiddenForm}>
        <label htmlFor="pf-selector" className="pf-visually-hidden">
          非表示にするCSSセレクタ
        </label>
        <input
          id="pf-selector"
          type="text"
          placeholder="例: header.site-header, .cookie-banner"
          value={selector}
          onChange={(e) => setSelector(e.target.value)}
          className={styles.textInput}
        />
        <label htmlFor="pf-selector-label" className="pf-visually-hidden">
          ラベル(任意)
        </label>
        <input
          id="pf-selector-label"
          type="text"
          placeholder="ラベル(任意、例: 広告バナー)"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          className={styles.textInput}
        />
        <button type="submit" className={styles.smallButton} disabled={!selector.trim()}>
          非表示にする
        </button>
      </form>

      <ul className={styles.list}>
        {job.hiddenElements.length === 0 && <li className={styles.muted}>非表示に設定した要素はありません。</li>}
        {job.hiddenElements.map((rule) => (
          <li key={rule.id} className={styles.listItem}>
            <div>
              <code className={styles.code}>{rule.selector}</code>
              {rule.label && <div className={styles.muted}>{rule.label}</div>}
            </div>
            <button type="button" className={styles.smallButtonGhost} onClick={() => void restoreHiddenElement(rule.id)}>
              取り消し
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
