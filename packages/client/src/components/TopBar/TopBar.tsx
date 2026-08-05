import React, { useState } from 'react';
import { useJob } from '../../state/JobContext';
import { pdfUrl } from '../../api/client';
import { HtmlInputModal } from './HtmlInputModal';
import { PrintGuideModal } from './PrintGuideModal';
import styles from './TopBar.module.css';

export function TopBar(): React.ReactElement {
  const { job, phase, submitUrl, submitFile } = useJob();
  const [url, setUrl] = useState('');
  const [htmlModalOpen, setHtmlModalOpen] = useState(false);
  const [printGuideOpen, setPrintGuideOpen] = useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const busy = phase === 'submitting' || phase === 'polling';
  const canOutput = job?.status === 'completed';

  const handleLoad = (e: React.FormEvent): void => {
    e.preventDefault();
    if (!url.trim()) return;
    void submitUrl(url.trim());
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>): void => {
    const file = e.target.files?.[0];
    if (file) void submitFile(file);
    e.target.value = '';
  };

  return (
    <header className={styles.bar} role="banner">
      <div className={styles.brand}>
        <span className={styles.logoMark} aria-hidden="true">
          A4
        </span>
        <span className={styles.title}>PrintFit A4 WebPage</span>
        <span className={styles.subtitle}>WebページA4印刷・プレビューシステム</span>
      </div>

      <form className={styles.urlForm} onSubmit={handleLoad}>
        <label htmlFor="pf-url-input" className="pf-visually-hidden">
          読み込むページのURL
        </label>
        <input
          id="pf-url-input"
          type="url"
          inputMode="url"
          placeholder="https://example.com/article"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          className={styles.urlInput}
          disabled={busy}
        />
        <button type="submit" className={styles.primaryButton} disabled={busy || !url.trim()}>
          {busy ? '読み込み中…' : '読み込み'}
        </button>
      </form>

      <div className={styles.actions}>
        <button type="button" className={styles.secondaryButton} onClick={() => setHtmlModalOpen(true)} disabled={busy}>
          HTML入力
        </button>
        <button
          type="button"
          className={styles.secondaryButton}
          onClick={() => fileInputRef.current?.click()}
          disabled={busy}
        >
          ファイルを開く
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".html,.htm,text/html"
          className="pf-visually-hidden"
          onChange={handleFileChange}
          aria-label="ローカルHTMLファイルを選択"
        />
        <a
          className={styles.secondaryButton}
          href={job ? pdfUrl(job.id) : undefined}
          aria-disabled={!canOutput}
          onClick={(e) => {
            if (!canOutput) e.preventDefault();
          }}
          download
        >
          PDF保存
        </a>
        <button
          type="button"
          className={styles.primaryButton}
          disabled={!canOutput}
          onClick={() => setPrintGuideOpen(true)}
        >
          印刷
        </button>
      </div>

      {htmlModalOpen && <HtmlInputModal onClose={() => setHtmlModalOpen(false)} />}
      {printGuideOpen && job && <PrintGuideModal jobId={job.id} onClose={() => setPrintGuideOpen(false)} />}
    </header>
  );
}
