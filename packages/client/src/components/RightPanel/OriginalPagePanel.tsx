import React, { useState } from 'react';
import { useJob } from '../../state/JobContext';
import styles from './RightPanel.module.css';

export function OriginalPagePanel(): React.ReactElement {
  const { job } = useJob();
  const [embedFailed, setEmbedFailed] = useState(false);

  if (!job) {
    return <p className={styles.muted}>ジョブを読み込むと元ページを表示します。</p>;
  }

  if (job.source.type !== 'url' || !job.sourceUrl) {
    return (
      <p className={styles.muted}>
        HTML直接入力・ファイルアップロードで作成したジョブには、比較表示できる元ページのURLがありません。
      </p>
    );
  }

  return (
    <div>
      <p className={styles.muted}>
        A4プレビュー(中央)と左右に並べて比較できます。サイト側の設定により埋め込み表示がブロックされる場合があります。
      </p>
      {embedFailed ? (
        <p className={styles.muted}>
          このページは埋め込み表示できませんでした。
          <a href={job.sourceUrl} target="_blank" rel="noreferrer">
            新しいタブで開く
          </a>
        </p>
      ) : (
        <iframe
          title="元ページのプレビュー"
          src={job.sourceUrl}
          sandbox="allow-same-origin allow-scripts allow-popups"
          className={styles.originalFrame}
          onError={() => setEmbedFailed(true)}
        />
      )}
    </div>
  );
}
