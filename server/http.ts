import { HttpError } from './types';

export const json = (data: unknown, status = 200, headers: Record<string, string> | Headers = {}) => {
  const h = new Headers(headers);
  if (!h.has('Content-Type')) h.set('Content-Type', 'application/json');
  if (!h.has('Cache-Control')) h.set('Cache-Control', 'no-store');
  if (!h.has('X-Content-Type-Options')) h.set('X-Content-Type-Options', 'nosniff');
  return new Response(JSON.stringify(data), { status, headers: h });
};

export const errorResponse = (e: unknown) => {
  if (e instanceof HttpError) return json({ error: e.message }, e.status);
  console.error('Unhandled error', e);
  return json({ error: 'Something went wrong on the server.' }, 500);
};

export const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

export function isEmail(value: string): boolean {
  return value.length <= 200 && EMAIL_RE.test(value);
}

export async function readBody<T = Record<string, unknown>>(request: Request, maxBytes = 1_000_000): Promise<T> {
  const buf = await request.arrayBuffer();
  if (buf.byteLength > maxBytes) throw new HttpError(413, 'Request too large.');
  const text = new TextDecoder().decode(buf);
  try {
    const v = JSON.parse(text || '{}');
    if (v === null || typeof v !== 'object' || Array.isArray(v)) throw new Error();
    return v as T;
  } catch {
    throw new HttpError(400, 'Request body must be a JSON object.');
  }
}

/**
 * CSRF defence for state-changing requests: the session cookie is SameSite=Lax, and we additionally require a
 * custom header (which cross-site forms cannot send) and a matching Origin when the browser supplies one.
 */
export function assertSameOriginWrite(request: Request) {
  if (request.headers.get('X-Requested-With') !== 'l2l') throw new HttpError(403, 'Missing request header.');
  const origin = request.headers.get('Origin');
  if (origin && origin !== new URL(request.url).origin) throw new HttpError(403, 'Cross-origin request blocked.');
}

/** Prefer Cloudflare's connecting IP. Do not trust X-Forwarded-For — clients can spoof it. */
export const clientIp = (request: Request) => request.headers.get('CF-Connecting-IP')?.trim() || 'local';
