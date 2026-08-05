import React, { useState } from 'react';
import { useJob } from '../../state/JobContext';
import { OriginalPagePanel } from './OriginalPagePanel';
import { HiddenElementsPanel } from './HiddenElementsPanel';
import { WarningsPanel } from './WarningsPanel';
import { LogsPanel } from './LogsPanel';
import styles from './RightPanel.module.css';

type Tab = 'original' | 'hidden' | 'warnings' | 'logs';

const TABS: { id: Tab; label: string }[] = [
  { id: 'original', label: '元ページ' },
  { id: 'hidden', label: '非表示要素' },
  { id: 'warnings', label: '警告' },
  { id: 'logs', label: 'ログ' },
];

export function RightPanel(): React.ReactElement {
  const { job, undo, redo, canUndo, canRedo, resetAll } = useJob();
  const [tab, setTab] = useState<Tab>('original');

  const warningCount = job?.warnings.length ?? 0;

  return (
    <aside className={styles.panel} aria-label="詳細情報パネル">
      <div className={styles.historyBar}>
        <button type="button" onClick={() => void undo()} disabled={!canUndo} aria-label="元に戻す">
          ↶ 元に戻す
        </button>
        <button type="button" onClick={() => void redo()} disabled={!canRedo} aria-label="やり直す">
          ↷ やり直す
        </button>
        <button type="button" onClick={() => void resetAll()} disabled={!job} aria-label="編集内容を初期化">
          編集を初期化
        </button>
      </div>

      <div role="tablist" aria-label="詳細パネルの切り替え" className={styles.tabList}>
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            id={`pf-tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`pf-tabpanel-${t.id}`}
            className={tab === t.id ? styles.tabActive : styles.tab}
            onClick={() => setTab(t.id)}
          >
            {t.label}
            {t.id === 'warnings' && warningCount > 0 && <span className={styles.tabBadge}>{warningCount}</span>}
          </button>
        ))}
      </div>

      <div className={styles.tabPanels}>
        <div role="tabpanel" id="pf-tabpanel-original" aria-labelledby="pf-tab-original" hidden={tab !== 'original'}>
          <OriginalPagePanel />
        </div>
        <div role="tabpanel" id="pf-tabpanel-hidden" aria-labelledby="pf-tab-hidden" hidden={tab !== 'hidden'}>
          <HiddenElementsPanel />
        </div>
        <div role="tabpanel" id="pf-tabpanel-warnings" aria-labelledby="pf-tab-warnings" hidden={tab !== 'warnings'}>
          <WarningsPanel />
        </div>
        <div role="tabpanel" id="pf-tabpanel-logs" aria-labelledby="pf-tab-logs" hidden={tab !== 'logs'}>
          <LogsPanel />
        </div>
      </div>
    </aside>
  );
}
