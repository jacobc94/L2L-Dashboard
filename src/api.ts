// Thin client for the Cloudflare Pages Functions API in /functions and /server.

const TAB_USER_KEY = 'l2l_tab_user_v1';

/** Per-tab active cloud user id (stored in sessionStorage so each browser tab can use a different account). */
export function getTabUserId(): string | null {
  try {
    if (typeof sessionStorage === 'undefined') return null;
    return sessionStorage.getItem(TAB_USER_KEY) || null;
  } catch {
    return null;
  }
}

export function setTabUserId(id: string | null): void {
  try {
    if (typeof sessionStorage === 'undefined') return;
    if (id) sessionStorage.setItem(TAB_USER_KEY, id);
    else sessionStorage.removeItem(TAB_USER_KEY);
  } catch {
    /* private mode / quota */
  }
}

export function tabAuthHeaders(): Record<string, string> {
  const id = getTabUserId();
  return id ? { 'X-L2L-User': id } : {};
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function api<T = unknown>(path: string, init: { method?: string; body?: unknown; headers?: Record<string, string> } = {}): Promise<{ status: number; data: T; headers: Headers }> {
  const method = init.method ?? (init.body !== undefined ? 'POST' : 'GET');
  const res = await fetch(`/api/${path}`, {
    method,
    credentials: 'same-origin',
    headers: {
      ...tabAuthHeaders(),
      ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      // Required by the server on every state-changing request (CSRF defence)
      ...(method !== 'GET' ? { 'X-Requested-With': 'l2l' } : {}),
      ...init.headers,
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  if (res.status === 304) return { status: 304, data: undefined as T, headers: res.headers };
  let data: unknown = null;
  const text = await res.text();
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string } | null)?.error ?? `Request failed (${res.status})`);
  return { status: res.status, data: data as T, headers: res.headers };
}

export interface ActiveAccount {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'coach' | 'client';
}

export interface CloudStatus {
  mode: 'cloud';
  configured: boolean;
  problems?: string[];
  needsBootstrap: boolean;
  user?: { id: string; role: 'admin' | 'coach' | 'client' } | null;
  accounts?: ActiveAccount[];
  canEmail?: boolean;
}

/** Detects whether the real backend is present. Anything else (plain `vite` dev, static hosting) means demo mode. */
export async function detectBackend(): Promise<CloudStatus | null> {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 4000);
    const res = await fetch('/api/auth/status', { credentials: 'same-origin', headers: tabAuthHeaders(), signal: ctl.signal });
    clearTimeout(t);
    if (!res.headers.get('content-type')?.includes('application/json')) return null;
    const data = (await res.json()) as CloudStatus;
    return data?.mode === 'cloud' ? data : null;
  } catch {
    return null;
  }
}

// ── Assessment report files (live mode only) ──

export const MAX_REPORT_BYTES = 10 * 1024 * 1024;

/** Uploads a PDF to an assessment step. Returns an error message, or null on success. */
export async function uploadReport(engagementId: string, taskId: string, file: File): Promise<string | null> {
  if (file.size > MAX_REPORT_BYTES) return 'That file is larger than 10 MB.';
  if (file.type && file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name)) return 'Only PDF files can be attached.';
  const qs = new URLSearchParams({ engagementId, taskId, name: file.name });
  try {
    const res = await fetch(`/api/files/upload?${qs}`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { ...tabAuthHeaders(), 'Content-Type': 'application/pdf', 'X-Requested-With': 'l2l' },
      body: file,
    });
    if (res.ok) return null;
    const data = (await res.json().catch(() => null)) as { error?: string } | null;
    return data?.error ?? `Upload failed (${res.status}).`;
  } catch {
    return 'Upload failed. Check your connection and try again.';
  }
}

/**
 * Opens a report in a new tab. The tab is opened straight away (inside the click, so pop-up blockers allow it) and
 * filled once the PDF arrives; fetching it ourselves sends this tab's account header, so the right person is checked.
 */
export async function openReport(engagementId: string, fileId: string, name: string): Promise<string | null> {
  const win = window.open('', '_blank');
  try {
    const res = await fetch(`/api/files/${encodeURIComponent(engagementId)}/${encodeURIComponent(fileId)}`, { credentials: 'same-origin', headers: tabAuthHeaders() });
    if (!res.ok) { win?.close(); return res.status === 404 ? 'That report is no longer available.' : `Couldn't open the report (${res.status}).`; }
    const url = URL.createObjectURL(await res.blob());
    if (win) win.location.href = url;
    else { const a = document.createElement('a'); a.href = url; a.download = name; a.click(); }
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return null;
  } catch {
    win?.close();
    return 'Couldn\'t open the report. Check your connection and try again.';
  }
}

export async function deleteReport(engagementId: string, fileId: string): Promise<string | null> {
  try {
    await api('files/delete', { body: { engagementId, fileId } });
    return null;
  } catch (e) {
    return e instanceof ApiError ? e.message : 'Couldn\'t remove the report.';
  }
}
