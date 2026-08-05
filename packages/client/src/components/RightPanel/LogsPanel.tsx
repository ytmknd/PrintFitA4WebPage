import React from 'react';
import { useJob } from '../../state/JobContext';
import styles from './RightPanel.module.css';

export function LogsPanel(): React.ReactElement {
  const { job } = useJob();

  if (!job) return <p className={styles.muted}>ジョブを読み込むと処理ログが表示されます。</p>;
  if (job.logs?.length === 0 || !job.logs) return <p className={styles.muted}>処理ログはまだありません。</p>;

  return (
    <ul className={styles.logList}>
      {job.logs.map((log) => (
        <li key={log.id} className={styles.logItem}>
          <span className={styles.logTime}>{new Date(log.timestamp).toLocaleTimeString('ja-JP')}</span>
          <span>{log.message}</span>
        </li>
      ))}
    </ul>
  );
}
