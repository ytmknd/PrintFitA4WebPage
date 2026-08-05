import React from 'react';
import { JobProvider } from './state/JobContext';
import { TopBar } from './components/TopBar/TopBar';
import { LeftSidebar } from './components/LeftSidebar/LeftSidebar';
import { CenterPreview } from './components/CenterPreview/CenterPreview';
import { RightPanel } from './components/RightPanel/RightPanel';
import styles from './App.module.css';

export default function App(): React.ReactElement {
  return (
    <JobProvider>
      <a href="#pf-main" className="pf-skip-link">
        メインコンテンツへスキップ
      </a>
      <div className={styles.layout}>
        <TopBar />
        <div className={styles.body}>
          <LeftSidebar />
          <main id="pf-main" className={styles.center} tabIndex={-1}>
            <CenterPreview />
          </main>
          <RightPanel />
        </div>
      </div>
    </JobProvider>
  );
}
