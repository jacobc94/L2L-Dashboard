// Assessment report uploads (DiSC, Five Behaviors, LPI 360 PDFs).
// The PDF bytes live privately in R2 under files/<engagementId>/<fileId>.pdf; the file's name and size live on the
// pre-program step in the engagement's JSON. Only these endpoints change a step's `files`.
import type { PreTask, TaskFile } from '../src/types';
import { nowIso } from '../src/utils/dates';
import { b64url, randomBytes } from './crypto';
import { bucketOf, db, readJson, writeJson, ID_RE } from './db';
import { assertSameOriginWrite, json } from './http';
import { EngagementFile, Env, HttpError, R2Bucket, SessionUser } from './types';

export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_FILES_PER_STEP = 10;
/** Step kinds that can carry reports */
export const FILE_KINDS: PreTask['kind'][] = ['assessment'];

export const fileKey = (engagementId: string, fileId: string) => `files/${engagementId}/${fileId}.pdf`;

const isPdf = (bytes: Uint8Array) => bytes.length >= 5 && String.fromCharCode(...bytes.slice(0, 5)) === '%PDF-';

/** Keep a readable, safe file name: no paths, no control characters, ends in .pdf */
export function cleanFileName(raw: string | null): string {
  let name = (raw ?? '').split(/[\\/]/).pop() ?? '';
  name = name.replace(/[\u0000-\u001f\u007f"<>|*?:]/g, '').replace(/\s+/g, ' ').trim();
  if (!name || name === '.pdf') name = 'report.pdf';
  if (!/\.pdf$/i.test(name)) name += '.pdf';
  if (name.length > 120) name = name.slice(0, 116).replace(/[\uD800-\uDBFF]$/, '') + '.pdf';
  return name;
}

async function loadEngagement(b: R2Bucket, engagementId: string) {
  if (!ID_RE.test(engagementId)) throw new HttpError(404, 'Not found.');
  const v = await readJson<EngagementFile | null>(b, db.engagementKey(engagementId), null);
  if (!v.data) throw new HttpError(404, 'Not found.');
  return v as { data: EngagementFile; etag: string };
}

const canManage = (user: SessionUser, f: EngagementFile) => user.role === 'admin' || (user.role === 'coach' && f.engagement.coachId === user.id);

/** Same rule the server uses to decide which steps a client is sent (see scope.ts). */
const clientCanSee = (user: SessionUser, f: EngagementFile, t: PreTask) =>
  user.role === 'client' && f.engagement.clientIds.includes(user.id) && t.assignee === 'client' && (!t.clientId || t.clientId === user.id);

async function staffName(b: R2Bucket, user: SessionUser) {
  const dir = (await db.directory(b)).data;
  return dir?.staff.find((s) => s.id === user.id)?.name ?? 'L2L';
}

/** Read-modify-write one step with compare-and-swap retries. */
async function updateTask(b: R2Bucket, engagementId: string, taskId: string, fn: (t: PreTask, f: EngagementFile) => void) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const cur = await loadEngagement(b, engagementId);
    const t = cur.data.preTasks.find((x) => x.id === taskId);
    if (!t) throw new HttpError(404, 'That step no longer exists.');
    fn(t, cur.data);
    if (await writeJson(b, db.engagementKey(engagementId), cur.data, cur.etag)) return;
  }
  throw new HttpError(409, 'Someone else changed this at the same time. Please try again.');
}

/** POST /api/files/upload?engagementId=…&taskId=…&name=…  (body: the raw PDF bytes) */
export async function uploadFile(request: Request, env: Env, user: SessionUser): Promise<Response> {
  assertSameOriginWrite(request);
  const b = bucketOf(env);
  const q = new URL(request.url).searchParams;
  const engagementId = q.get('engagementId') ?? '';
  const taskId = q.get('taskId') ?? '';
  const { data: f } = await loadEngagement(b, engagementId);
  if (!canManage(user, f)) throw new HttpError(403, 'Only the coach on this program or an admin can attach reports.');
  const task = f.preTasks.find((t) => t.id === taskId);
  if (!task) throw new HttpError(404, 'That step no longer exists.');
  if (!FILE_KINDS.includes(task.kind)) throw new HttpError(400, 'Reports can only be attached to assessment steps.');
  if ((task.files?.length ?? 0) >= MAX_FILES_PER_STEP) throw new HttpError(400, `A step can hold up to ${MAX_FILES_PER_STEP} reports. Remove one first.`);

  const declared = Number(request.headers.get('Content-Length') ?? '0');
  if (declared > MAX_FILE_BYTES) throw new HttpError(413, 'That file is larger than 10 MB.');
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length === 0) throw new HttpError(400, 'That file is empty.');
  if (bytes.length > MAX_FILE_BYTES) throw new HttpError(413, 'That file is larger than 10 MB.');
  if (!isPdf(bytes)) throw new HttpError(415, 'Only PDF files can be attached.');

  const file: TaskFile = {
    id: `f_${b64url(randomBytes(9))}`,
    name: cleanFileName(q.get('name')),
    size: bytes.length,
    uploadedAt: nowIso(),
    uploadedByName: await staffName(b, user),
  };
  const key = fileKey(engagementId, file.id);
  await b.put(key, bytes, { httpMetadata: { contentType: 'application/pdf' } });
  try {
    await updateTask(b, engagementId, taskId, (t, current) => {
      if (!canManage(user, current)) throw new HttpError(403, 'Only the coach on this program or an admin can attach reports.');
      if (t.kind !== task.kind || t.assignee !== task.assignee || (t.clientId ?? '') !== (task.clientId ?? '')) {
        throw new HttpError(409, 'This step changed while the report was uploading. Please try again.');
      }
      if ((t.files?.length ?? 0) >= MAX_FILES_PER_STEP) throw new HttpError(400, `A step can hold up to ${MAX_FILES_PER_STEP} reports. Remove one first.`);
      t.files = [...(t.files ?? []), file];
    });
  } catch (e) {
    await b.delete(key); // never leave an orphaned PDF behind
    throw e;
  }
  return json({ file });
}

function findFile(f: EngagementFile, fileId: string) {
  for (const t of f.preTasks) {
    const file = t.files?.find((x) => x.id === fileId);
    if (file) return { task: t, file };
  }
  return null;
}

/** GET /api/files/<engagementId>/<fileId> — streams the PDF to someone allowed to see it. */
export async function downloadFile(env: Env, user: SessionUser, engagementId: string, fileId: string): Promise<Response> {
  const b = bucketOf(env);
  const { data: f } = await loadEngagement(b, engagementId);
  const hit = ID_RE.test(fileId) ? findFile(f, fileId) : null;
  // Same 404 whether the file is missing or not theirs, so ids can't be probed
  if (!hit || !(canManage(user, f) || clientCanSee(user, f, hit.task))) throw new HttpError(404, 'Not found.');
  const obj = await b.get(fileKey(engagementId, fileId));
  if (!obj) throw new HttpError(404, 'Not found.');
  const ascii = hit.file.name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '');
  return new Response(await obj.arrayBuffer(), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(hit.file.name)}`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "sandbox; default-src 'none'",
    },
  });
}

/** POST /api/files/delete  { engagementId, fileId } */
export async function deleteFile(request: Request, env: Env, user: SessionUser, body: { engagementId?: unknown; fileId?: unknown }): Promise<Response> {
  assertSameOriginWrite(request);
  const b = bucketOf(env);
  const engagementId = typeof body.engagementId === 'string' ? body.engagementId : '';
  const fileId = typeof body.fileId === 'string' ? body.fileId : '';
  const { data: f } = await loadEngagement(b, engagementId);
  if (!canManage(user, f)) throw new HttpError(403, 'Only the coach on this program or an admin can remove reports.');
  const hit = ID_RE.test(fileId) ? findFile(f, fileId) : null;
  if (!hit) throw new HttpError(404, 'That report was already removed.');
  await updateTask(b, engagementId, hit.task.id, (t, current) => {
    if (!canManage(user, current)) throw new HttpError(403, 'Only the coach on this program or an admin can remove reports.');
    t.files = (t.files ?? []).filter((x) => x.id !== fileId);
    if (!t.files.length) delete t.files;
  });
  await b.delete(fileKey(engagementId, fileId));
  return json({ ok: true });
}
