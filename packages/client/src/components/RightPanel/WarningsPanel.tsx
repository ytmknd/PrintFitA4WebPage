import React from 'react';
import { useJob } from '../../state/JobContext';
import styles from './RightPanel.module.css';

const SEVERITY_LABEL: Record<string, string> = { info: '情報', warning: '警告', error: 'エラー' };
const SEVERITY_ICON: Record<string, string> = { info: 'ℹ', warning: '⚠', error: '✕' };

export function WarningsPanel(): React.ReactElement {
  const { job } = useJob();

  if (!job) return <p className={styles.muted}>ジョブを読み込むと警告が表示されます。</p>;
  if (job.warnings.length === 0) return <p className={styles.muted}>現在、警告はありません。</p>;

  return (
    <ul className={styles.list}>
      {job.warnings.map((w) => (
        <li key={w.id} className={styles.listItem}>
          <span className={styles[`severity_${w.severity}`] ?? ''}>
            <span aria-hidden="true">{SEVERITY_ICON[w.severity]}</span> {SEVERITY_LABEL[w.severity]}
          </span>
          <div>{w.message}</div>
          {typeof w.pageNumber === 'number' && <div className={styles.muted}>{w.pageNumber}ページ目</div>}
        </li>
      ))}
    </ul>
  );
}
