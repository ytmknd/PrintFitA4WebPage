import type { CreateJobRequest, PrintJobView, UpdateSettingsRequest } from '@printfit/shared';

const BASE = '/api/jobs';

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function handle<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let message = '通信エラーが発生しました。しばらくしてから再試行してください。';
    let code: string | undefined;
    try {
      const body = (await res.json()) as { error?: { message?: string; code?: string } };
      if (body?.error?.message) message = body.error.message;
      code = body?.error?.code;
    } catch {
      /* ボディがJSONでない場合は既定メッセージを使う */
    }
    throw new ApiError(message, res.status, code);
  }
  return res.json() as Promise<T>;
}

export interface JobResponse {
  job: PrintJobView;
}

export async function createJobFromRequest(request: CreateJobRequest): Promise<JobResponse> {
  const res = await fetch(BASE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  });
  return handle<JobResponse>(res);
}

export async function createJobFromForm(form: FormData): Promise<JobResponse> {
  const res = await fetch(BASE, { method: 'POST', body: form });
  return handle<JobResponse>(res);
}

export async function getJob(id: string): Promise<JobResponse> {
  const res = await fetch(`${BASE}/${id}`);
  return handle<JobResponse>(res);
}

export async function getPreview(id: string): Promise<JobResponse> {
  const res = await fetch(`${BASE}/${id}/preview`);
  return handle<JobResponse>(res);
}

export function pagePngUrl(id: string, pageNumber: number): string {
  return `${BASE}/${id}/pages/${pageNumber}?t=${Date.now()}`;
}

export function pdfUrl(id: string): string {
  return `${BASE}/${id}/pdf`;
}

export async function updateSettings(id: string, patch: UpdateSettingsRequest): Promise<JobResponse> {
  const res = await fetch(`${BASE}/${id}/settings`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  return handle<JobResponse>(res);
}

export async function rerender(id: string): Promise<JobResponse> {
  const res = await fetch(`${BASE}/${id}/rerender`, { method: 'POST' });
  return handle<JobResponse>(res);
}

export async function deleteJob(id: string): Promise<void> {
  const res = await fetch(`${BASE}/${id}`, { method: 'DELETE' });
  if (!res.ok && res.status !== 404) {
    await handle(res);
  }
}
