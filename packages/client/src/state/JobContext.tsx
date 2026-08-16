import React, { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef } from 'react';
import type {
  Annotation,
  CreateJobRequest,
  HiddenElementRule,
  PaginationRule,
  PrintJobView,
  UpdateSettingsRequest,
} from '@printfit/shared';
import * as api from '../api/client';

interface EditSnapshot {
  hiddenElements: HiddenElementRule[];
  paginationRule: PaginationRule;
  annotations: Annotation[];
}

type Phase = 'idle' | 'submitting' | 'polling' | 'ready' | 'error';

interface State {
  job: PrintJobView | null;
  phase: Phase;
  errorMessage: string | null;
  history: EditSnapshot[];
  historyIndex: number;
}

type Action =
  | { type: 'SUBMITTING' }
  | { type: 'JOB_UPDATED'; job: PrintJobView; resetHistory?: boolean }
  | { type: 'ERROR'; message: string }
  | { type: 'POLLING' }
  | { type: 'PUSH_HISTORY'; snapshot: EditSnapshot }
  | { type: 'SET_HISTORY_INDEX'; index: number }
  | { type: 'RESET' };

const initialState: State = {
  job: null,
  phase: 'idle',
  errorMessage: null,
  history: [],
  historyIndex: -1,
};

function snapshotOf(job: PrintJobView): EditSnapshot {
  return { hiddenElements: job.hiddenElements, paginationRule: job.paginationRule, annotations: job.annotations };
}

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'SUBMITTING':
      return { ...state, phase: 'submitting', errorMessage: null };
    case 'POLLING':
      return { ...state, phase: 'polling' };
    case 'JOB_UPDATED': {
      const isTerminal = action.job.status === 'completed' || action.job.status === 'failed';
      const nextHistory = action.resetHistory ? [snapshotOf(action.job)] : state.history;
      const nextIndex = action.resetHistory ? 0 : state.historyIndex;
      return {
        ...state,
        job: action.job,
        phase: isTerminal ? 'ready' : 'polling',
        errorMessage: action.job.status === 'failed' ? action.job.errorMessage ?? '処理に失敗しました' : null,
        history: nextHistory,
        historyIndex: nextIndex,
      };
    }
    case 'ERROR':
      return { ...state, phase: 'error', errorMessage: action.message };
    case 'PUSH_HISTORY': {
      const truncated = state.history.slice(0, state.historyIndex + 1);
      const nextHistory = [...truncated, action.snapshot];
      return { ...state, history: nextHistory, historyIndex: nextHistory.length - 1 };
    }
    case 'SET_HISTORY_INDEX':
      return { ...state, historyIndex: action.index };
    case 'RESET':
      return initialState;
    default:
      return state;
  }
}

interface JobContextValue extends State {
  submitUrl: (url: string, settings?: Partial<CreateJobRequest>) => Promise<void>;
  submitHtml: (html: string) => Promise<void>;
  submitFile: (file: File) => Promise<void>;
  patchSettings: (patch: UpdateSettingsRequest, opts?: { rerender?: boolean }) => Promise<void>;
  triggerRerender: () => Promise<void>;
  toggleHideElement: (selector: string, label?: string) => Promise<void>;
  restoreHiddenElement: (id: string) => Promise<void>;
  addAnnotation: (input: Omit<Annotation, 'id' | 'createdAt'>) => Promise<void>;
  removeAnnotation: (id: string) => Promise<void>;
  setManualSplit: (pageIndex: number, newSourceY1: number) => Promise<void>;
  resetManualSplits: () => Promise<void>;
  undo: () => Promise<void>;
  redo: () => Promise<void>;
  canUndo: boolean;
  canRedo: boolean;
  resetAll: () => Promise<void>;
  removeJob: () => Promise<void>;
}

const JobContext = createContext<JobContextValue | undefined>(undefined);

const POLL_INTERVAL_MS = 1200;
const ACTIVE_STATUSES = new Set(['queued', 'loading', 'rendering', 'paginating']);

export function JobProvider({ children }: { children: React.ReactNode }): React.ReactElement {
  const [state, dispatch] = useReducer(reducer, initialState);
  const pollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const jobIdRef = useRef<string | null>(null);

  const stopPolling = useCallback(() => {
    if (pollTimer.current) {
      clearTimeout(pollTimer.current);
      pollTimer.current = null;
    }
  }, []);

  const poll = useCallback(
    (id: string) => {
      stopPolling();
      pollTimer.current = setTimeout(async () => {
        try {
          const { job } = await api.getJob(id);
          dispatch({ type: 'JOB_UPDATED', job });
          if (ACTIVE_STATUSES.has(job.status)) {
            poll(id);
          }
        } catch (err) {
          dispatch({ type: 'ERROR', message: err instanceof Error ? err.message : '通信エラーが発生しました' });
        }
      }, POLL_INTERVAL_MS);
    },
    [stopPolling],
  );

  useEffect(() => stopPolling, [stopPolling]);

  const startJob = useCallback(
    async (creator: () => Promise<api.JobResponse>) => {
      dispatch({ type: 'SUBMITTING' });
      try {
        const { job } = await creator();
        jobIdRef.current = job.id;
        dispatch({ type: 'JOB_UPDATED', job, resetHistory: true });
        if (ACTIVE_STATUSES.has(job.status)) {
          dispatch({ type: 'POLLING' });
          poll(job.id);
        }
      } catch (err) {
        dispatch({ type: 'ERROR', message: err instanceof Error ? err.message : '通信エラーが発生しました' });
      }
    },
    [poll],
  );

  const submitUrl = useCallback(
    async (url: string, settings?: Partial<CreateJobRequest>) => {
      await startJob(() =>
        api.createJobFromRequest({
          source: { type: 'url', url },
          ...settings,
        }),
      );
    },
    [startJob],
  );

  const submitHtml = useCallback(
    async (html: string) => {
      await startJob(() => api.createJobFromRequest({ source: { type: 'html', html } }));
    },
    [startJob],
  );

  const submitFile = useCallback(
    async (file: File) => {
      const form = new FormData();
      form.set('file', file);
      form.set('settings', JSON.stringify({}));
      await startJob(() => api.createJobFromForm(form));
    },
    [startJob],
  );

  const patchSettings = useCallback(
    async (patch: UpdateSettingsRequest, opts?: { rerender?: boolean }) => {
      const id = jobIdRef.current;
      if (!id) return;
      try {
        const { job } = await api.updateSettings(id, patch);
        dispatch({ type: 'JOB_UPDATED', job });
        if (opts?.rerender ?? true) {
          const { job: rerendered } = await api.rerender(id);
          dispatch({ type: 'JOB_UPDATED', job: rerendered });
          dispatch({ type: 'POLLING' });
          poll(id);
        }
      } catch (err) {
        dispatch({ type: 'ERROR', message: err instanceof Error ? err.message : '設定の更新に失敗しました' });
      }
    },
    [poll],
  );

  const triggerRerender = useCallback(async () => {
    const id = jobIdRef.current;
    if (!id) return;
    try {
      const { job } = await api.rerender(id);
      dispatch({ type: 'JOB_UPDATED', job });
      dispatch({ type: 'POLLING' });
      poll(id);
    } catch (err) {
      dispatch({ type: 'ERROR', message: err instanceof Error ? err.message : '再レンダリングに失敗しました' });
    }
  }, [poll]);

  const toggleHideElement = useCallback(
    async (selector: string, label?: string) => {
      if (!state.job) return;
      const newRule: HiddenElementRule = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        selector,
        label,
        createdAt: new Date().toISOString(),
      };
      const hiddenElements = [...state.job.hiddenElements, newRule];
      dispatch({
        type: 'PUSH_HISTORY',
        snapshot: { hiddenElements, paginationRule: state.job.paginationRule, annotations: state.job.annotations },
      });
      await patchSettings({ hiddenElements });
    },
    [state.job, patchSettings],
  );

  const restoreHiddenElement = useCallback(
    async (id: string) => {
      if (!state.job) return;
      const hiddenElements = state.job.hiddenElements.filter((h) => h.id !== id);
      dispatch({
        type: 'PUSH_HISTORY',
        snapshot: { hiddenElements, paginationRule: state.job.paginationRule, annotations: state.job.annotations },
      });
      await patchSettings({ hiddenElements });
    },
    [state.job, patchSettings],
  );

  const addAnnotation = useCallback(
    async (input: Omit<Annotation, 'id' | 'createdAt'>) => {
      if (!state.job) return;
      const newAnnotation: Annotation = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        createdAt: new Date().toISOString(),
        ...input,
      };
      const annotations = [...state.job.annotations, newAnnotation];
      dispatch({
        type: 'PUSH_HISTORY',
        snapshot: { hiddenElements: state.job.hiddenElements, paginationRule: state.job.paginationRule, annotations },
      });
      await patchSettings({ annotations });
    },
    [state.job, patchSettings],
  );

  const removeAnnotation = useCallback(
    async (id: string) => {
      if (!state.job) return;
      const annotations = state.job.annotations.filter((a) => a.id !== id);
      dispatch({
        type: 'PUSH_HISTORY',
        snapshot: { hiddenElements: state.job.hiddenElements, paginationRule: state.job.paginationRule, annotations },
      });
      await patchSettings({ annotations });
    },
    [state.job, patchSettings],
  );

  /**
   * プレビュー上でドラッグされた分割位置を確定する。
   * 対象より前の境界は現在の値をそのまま確定済みとして引き継ぎ、後ろは自動計算に委ねる
   * (1箇所直すたびに以降の全ページを指定し直さずに済むようにするため)。
   */
  const setManualSplit = useCallback(
    async (pageIndex: number, newSourceY1: number) => {
      if (!state.job) return;
      const precedingSplits = state.job.pages
        .slice(0, pageIndex)
        .map((p) => p.splitPositionsPx?.[1])
        .filter((y): y is number => typeof y === 'number');

      const paginationRule = {
        ...state.job.paginationRule,
        manualSplitPositionsPx: [...precedingSplits, newSourceY1],
      };
      dispatch({
        type: 'PUSH_HISTORY',
        snapshot: { hiddenElements: state.job.hiddenElements, paginationRule, annotations: state.job.annotations },
      });
      await patchSettings({ paginationRule });
    },
    [state.job, patchSettings],
  );

  /** ドラッグ調整をすべて破棄し、自動計算による分割位置へ戻す */
  const resetManualSplits = useCallback(async () => {
    if (!state.job) return;
    const paginationRule = { ...state.job.paginationRule, manualSplitPositionsPx: [] };
    dispatch({
      type: 'PUSH_HISTORY',
      snapshot: { hiddenElements: state.job.hiddenElements, paginationRule, annotations: state.job.annotations },
    });
    await patchSettings({ paginationRule });
  }, [state.job, patchSettings]);

  const applyHistoryIndex = useCallback(
    async (index: number) => {
      const snapshot = state.history[index];
      if (!snapshot) return;
      dispatch({ type: 'SET_HISTORY_INDEX', index });
      await patchSettings({
        hiddenElements: snapshot.hiddenElements,
        paginationRule: snapshot.paginationRule,
        annotations: snapshot.annotations,
      });
    },
    [state.history, patchSettings],
  );

  const undo = useCallback(async () => {
    if (state.historyIndex <= 0) return;
    await applyHistoryIndex(state.historyIndex - 1);
  }, [state.historyIndex, applyHistoryIndex]);

  const redo = useCallback(async () => {
    if (state.historyIndex >= state.history.length - 1) return;
    await applyHistoryIndex(state.historyIndex + 1);
  }, [state.historyIndex, state.history.length, applyHistoryIndex]);

  const resetAll = useCallback(async () => {
    if (!state.job) return;
    const emptyPagination: PaginationRule = {
      strategy: 'auto',
      manualBreaks: [],
      oversizedElementHandling: 'split',
      excludedPageNumbers: [],
      manualSplitPositionsPx: [],
    };
    dispatch({
      type: 'PUSH_HISTORY',
      snapshot: { hiddenElements: [], paginationRule: emptyPagination, annotations: [] },
    });
    await patchSettings({ hiddenElements: [], paginationRule: emptyPagination, annotations: [] });
  }, [state.job, patchSettings]);

  const removeJob = useCallback(async () => {
    const id = jobIdRef.current;
    stopPolling();
    if (id) {
      await api.deleteJob(id).catch(() => undefined);
    }
    jobIdRef.current = null;
    dispatch({ type: 'RESET' });
  }, [stopPolling]);

  const value = useMemo<JobContextValue>(
    () => ({
      ...state,
      submitUrl,
      submitHtml,
      submitFile,
      patchSettings,
      triggerRerender,
      toggleHideElement,
      restoreHiddenElement,
      addAnnotation,
      removeAnnotation,
      setManualSplit,
      resetManualSplits,
      undo,
      redo,
      canUndo: state.historyIndex > 0,
      canRedo: state.historyIndex < state.history.length - 1,
      resetAll,
      removeJob,
    }),
    [
      state,
      submitUrl,
      submitHtml,
      submitFile,
      patchSettings,
      triggerRerender,
      toggleHideElement,
      restoreHiddenElement,
      addAnnotation,
      removeAnnotation,
      setManualSplit,
      resetManualSplits,
      undo,
      redo,
      resetAll,
      removeJob,
    ],
  );

  return <JobContext.Provider value={value}>{children}</JobContext.Provider>;
}

export function useJob(): JobContextValue {
  const ctx = useContext(JobContext);
  if (!ctx) throw new Error('useJobはJobProviderの内側で使用してください');
  return ctx;
}
