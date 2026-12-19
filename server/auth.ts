import type { Role } from '../src/types';
import { DEFAULT_RESOURCES, DEFAULT_SETTINGS } from '../src/data/defaults';
import { db, bucketOf, listEngagementIds, readJson, update } from './db';
import { b64url, hashSecret, inviteCode, normalizeCode, randomBytes, sha256, signToken, timingSafeEqual, verifySecret, verifyToken } from './crypto';
import { assertSameOriginWrite, clientIp, isEmail, json, readBody } from './http';
import { mailConfigured, sendMail } from './mail';
import { fileKey } from './files';
import { stripReportsFor } from './reports';
import { EngagementFile, Env, HttpError, R2Bucket, SessionUser, UserCred } from './types';

export const COOKIE = 'l2l_session';
export const USER_HEADER = 'X-L2L-User';
const USER_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const cookieNameFor = (userId: string) => `${COOKIE}_${userId}`;
const SESSION_DAYS = 7;
const INVITE_DAYS = 7;
const WINDOW_MS = 15 * 60_000;
const LIMITS = { u: 5, ip: 30 };
const RESET_WINDOW_MS = 15 * 60_000;
const RESET_EXPIRY_MS = 60 * 60_000;
const MAGIC_EXPIRY_MS = 20 * 60_000;

const GENERIC_LOGIN_ERROR = "That email and password don't match.";
// Real PBKDF2 hash of a throwaway value, verified when the email is unknown so response time doesn't reveal which emails exist
const DUMMY = { hash: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', salt: 'AAAAAAAAAAAAAAAAAAAAAA', iters: 100_000 };

const secretOf = (env: Env) => {
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 24) throw new HttpError(503, 'Server is not configured: SESSION_SECRET is missing or too short.');
  return env.SESSION_SECRET;
};

export const appOrigin = (request: Request, env: Env) => (env.APP_URL || new URL(request.url).origin).replace(/\/+$/, '');

/** Public origin for links in email. Prefer the configured APP_URL so Host headers cannot rewrite them. */
export function trustedOrigin(request: Request, env: Env, feature = 'Email'): string {
  if (env.APP_URL) return resetOrigin(env, feature);
  return appOrigin(request, env);
}

// ── Rate limiting (stored in R2; best-effort, pair with a Cloudflare WAF rate-limit rule) ──
interface Attempts { count: number; windowStart: number }
async function attemptsKey(kind: 'u' | 'ip', id: string) {
  return `attempts/${kind}-${(await sha256(id.toLowerCase())).slice(0, 32)}.json`;
}
async function lockedFor(b: R2Bucket, kind: 'u' | 'ip', id: string): Promise<number> {
  const obj = await b.get(await attemptsKey(kind, id));
  if (!obj) return 0;
  const a = JSON.parse(await obj.text()) as Attempts;
  if (Date.now() - a.windowStart > WINDOW_MS) return 0;
  return a.count >= LIMITS[kind] ? Math.ceil((a.windowStart + WINDOW_MS - Date.now()) / 60_000) : 0;
}
async function recordFailure(b: R2Bucket, kind: 'u' | 'ip', id: string) {
  const key = await attemptsKey(kind, id);
  await update<Attempts, void>(b, key, () => ({ count: 0, windowStart: Date.now() }), (a) => {
    if (Date.now() - a.windowStart > WINDOW_MS) { a.count = 0; a.windowStart = Date.now(); }
    a.count++;
  });
}
async function clearFailures(b: R2Bucket, kind: 'u' | 'ip', id: string) {
  await b.delete(await attemptsKey(kind, id));
}
async function assertNotLocked(b: R2Bucket, request: Request, email: string) {
  const mins = Math.max(await lockedFor(b, 'u', email), await lockedFor(b, 'ip', clientIp(request)));
  if (mins > 0) throw new HttpError(429, `Too many attempts. Try again in about ${mins} minute${mins === 1 ? '' : 's'}.`);
}

async function limitToken(prefix: 'reset' | 'magic', b: R2Bucket, kind: 'request-email' | 'request-ip' | 'redeem-ip', id: string, limit: number) {
  const key = `${prefix}-attempts/${kind}-${(await sha256(id.toLowerCase())).slice(0, 32)}.json`;
  const allowed = await update<Attempts, boolean>(b, key, () => ({ count: 0, windowStart: Date.now() }), (a) => {
    if (Date.now() - a.windowStart >= RESET_WINDOW_MS) { a.count = 0; a.windowStart = Date.now(); }
    if (a.count >= limit) return false;
    a.count++;
    return true;
  });
  if (!allowed) throw new HttpError(429, prefix === 'reset' ? 'Too many reset attempts. Please try again later.' : 'Too many sign-in link requests. Please try again later.');
}
const limitReset = (b: R2Bucket, kind: 'request-email' | 'request-ip' | 'redeem-ip', id: string, limit: number) => limitToken('reset', b, kind, id, limit);
const limitMagic = (b: R2Bucket, kind: 'request-email' | 'request-ip' | 'redeem-ip', id: string, limit: number) => limitToken('magic', b, kind, id, limit);

function resetOrigin(env: Env, feature = 'Password reset'): string {
  if (!env.APP_URL) throw new HttpError(503, `${feature} is not configured. Contact an administrator.`);
  let url: URL;
  try { url = new URL(env.APP_URL); } catch { throw new HttpError(503, `${feature} is not configured. Contact an administrator.`); }
  if ((url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))) || url.username || url.password || url.search || url.hash) {
    throw new HttpError(503, `${feature} is not configured. Contact an administrator.`);
  }
  return url.toString().replace(/\/+$/, '');
}

// ── Sessions ──
async function setSessionCookie(request: Request, env: Env, user: UserCred): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + SESSION_DAYS * 86400;
  const token = await signToken({ u: user.id, sv: user.sv, exp }, secretOf(env));
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `${cookieNameFor(user.id)}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_DAYS * 86400}${secure}`;
}
const clearCookie = (request: Request, name = COOKIE) =>
  `${name}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${new URL(request.url).protocol === 'https:' ? '; Secure' : ''}`;

function parseCookies(request: Request): Array<[string, string]> {
  const raw = request.headers.get('Cookie');
  if (!raw) return [];
  const out: Array<[string, string]> = [];
  for (const part of raw.split(/;\s*/)) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    out.push([part.slice(0, eq), part.slice(eq + 1)]);
  }
  return out;
}

async function verifySessionToken(
  token: string,
  secret: string,
  users: Record<string, UserCred>,
  expectedUserId?: string,
): Promise<SessionUser | null> {
  const p = await verifyToken<{ u: string; sv: number; exp: number }>(token, secret);
  if (!p || p.exp < Date.now() / 1000) return null;
  if (expectedUserId && p.u !== expectedUserId) return null;
  const user = users[p.u];
  if (!user || user.sv !== p.sv || !user.hash) return null;
  return { id: user.id, role: user.role, tutorialSeen: !!user.tutorialSeenAt };
}

/** The signed-in user for this request, or null. Role always comes from the server's user file, never from the cookie. */
export async function getSession(request: Request, env: Env): Promise<SessionUser | null> {
  if (!env.SESSION_SECRET || !env.L2L_BUCKET) return null;
  const cookies = parseCookies(request).filter(([k]) => k === COOKIE || k.startsWith(`${COOKIE}_`));
  if (cookies.length === 0) return null;

  const requested = request.headers.get(USER_HEADER)?.trim() || '';
  const users = (await db.users(env.L2L_BUCKET)).data;

  if (requested) {
    if (!USER_ID_RE.test(requested)) return null;
    const named = cookies.find(([k]) => k === cookieNameFor(requested))?.[1];
    if (named) return await verifySessionToken(named, env.SESSION_SECRET, users, requested);
    const legacy = cookies.find(([k]) => k === COOKIE)?.[1];
    if (legacy) return await verifySessionToken(legacy, env.SESSION_SECRET, users, requested);
    return null;
  }

  const legacy = cookies.find(([k]) => k === COOKIE)?.[1];
  if (legacy) {
    const u = await verifySessionToken(legacy, env.SESSION_SECRET, users);
    if (u) return u;
  }
  const valid: SessionUser[] = [];
  const seen = new Set<string>();
  for (const [k, v] of cookies) {
    if (!k.startsWith(`${COOKIE}_`)) continue;
    const id = k.slice(COOKIE.length + 1);
    if (!USER_ID_RE.test(id) || seen.has(id)) continue;
    const u = await verifySessionToken(v, env.SESSION_SECRET, users, id);
    if (u) { seen.add(u.id); valid.push(u); }
  }
  return valid.length === 1 ? valid[0] : null;
}

async function getActiveAccounts(request: Request, env: Env, users: Record<string, UserCred>) {
  if (!env.SESSION_SECRET || !env.L2L_BUCKET) return [];
  const cookies = parseCookies(request);
  const found: SessionUser[] = [];
  const seen = new Set<string>();
  for (const [k, v] of cookies) {
    if (k === COOKIE) {
      const u = await verifySessionToken(v, env.SESSION_SECRET, users);
      if (u && !seen.has(u.id)) { seen.add(u.id); found.push(u); }
    } else if (k.startsWith(`${COOKIE}_`)) {
      const id = k.slice(COOKIE.length + 1);
      if (!USER_ID_RE.test(id) || seen.has(id)) continue;
      const u = await verifySessionToken(v, env.SESSION_SECRET, users, id);
      if (u) { seen.add(u.id); found.push(u); }
    }
  }
  if (found.length === 0) return [];
  const dir = (await db.directory(env.L2L_BUCKET)).data;
  return found.map((s) => {
    const person = s.role === 'client'
      ? dir?.clients.find((c) => c.id === s.id)
      : dir?.staff.find((st) => st.id === s.id);
    const email = person?.email ?? users[s.id]?.email ?? '';
    return { id: s.id, name: person?.name ?? email, email, role: s.role };
  });
}

export async function requireUser(request: Request, env: Env): Promise<SessionUser> {
  const u = await getSession(request, env);
  if (!u) throw new HttpError(401, 'Please sign in.');
  return u;
}

// ── Passcode policy ──
export function checkPasscode(passcode: unknown, email: string): string {
  if (typeof passcode !== 'string') throw new HttpError(400, 'Choose a password.');
  if (passcode.length < 10) throw new HttpError(400, 'Use at least 10 characters for your password.');
  if (passcode.length > 200) throw new HttpError(400, 'That password is too long.');
  if (/^(.)\1+$/.test(passcode) || passcode.toLowerCase() === email.toLowerCase()) throw new HttpError(400, 'Choose a less guessable password.');
  return passcode;
}

// ── Handlers ──
export async function status(request: Request, env: Env) {
  const problems: string[] = [];
  if (!env.L2L_BUCKET) problems.push('R2 binding L2L_BUCKET is missing');
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 24) problems.push('SESSION_SECRET is missing or too short');
  if (problems.length) return json({ mode: 'cloud', configured: false, problems, needsBootstrap: false });
  const users = (await db.users(env.L2L_BUCKET!)).data;
  const needsBootstrap = !Object.values(users).some((u) => u.role === 'admin');
  const user = await getSession(request, env);
  const accounts = await getActiveAccounts(request, env, users);
  return json({ mode: 'cloud', configured: true, needsBootstrap, user, accounts, canEmail: mailConfigured(env) });
}

/** Creates the very first admin. Only works while no admin exists, and only with the BOOTSTRAP_KEY secret. */
export async function bootstrap(request: Request, env: Env) {
  assertSameOriginWrite(request);
  const b = bucketOf(env);
  secretOf(env);
  const body = await readBody<{ key?: string; name?: string; email?: string; passcode?: string }>(request);
  if (!env.BOOTSTRAP_KEY) throw new HttpError(503, 'BOOTSTRAP_KEY is not set on the server.');
  await assertNotLocked(b, request, 'bootstrap');
  if (typeof body.key !== 'string' || !timingSafeEqual(body.key, env.BOOTSTRAP_KEY)) {
    await recordFailure(b, 'ip', clientIp(request));
    await recordFailure(b, 'u', 'bootstrap');
    throw new HttpError(403, 'That setup key is not correct.');
  }
  const name = String(body.name ?? '').trim().slice(0, 120);
  const email = String(body.email ?? '').trim().toLowerCase();
  if (!name || !isEmail(email)) throw new HttpError(400, 'Enter your name and a valid email.');
  const passcode = checkPasscode(body.passcode, email);
  const id = 'st_' + (await sha256(email)).slice(0, 8);
  const pw = await hashSecret(passcode);

  const created = await db.updateUsers(b, (users) => {
    if (Object.values(users).some((u) => u.role === 'admin')) return null;
    users[id] = { id, role: 'admin', email, hash: pw.hash, salt: pw.salt, iters: pw.iters, sv: 1, createdAt: new Date().toISOString() };
    return users[id];
  });
  if (!created) throw new HttpError(409, 'Setup has already been completed.');

  await b.put('directory.json', JSON.stringify({
    settings: DEFAULT_SETTINGS,
    staff: [{ id, name, title: 'Admin', email, role: 'admin', availability: [], timezone: 'Pacific Time' }],
    orgs: [], clients: [], resources: DEFAULT_RESOURCES,
  }), { httpMetadata: { contentType: 'application/json' }, onlyIf: { etagDoesNotMatch: '*' } });
  return json({ ok: true, user: { id, role: 'admin', tutorialSeen: false } }, 200, { 'Set-Cookie': await setSessionCookie(request, env, created) });
}

export async function login(request: Request, env: Env) {
  assertSameOriginWrite(request);
  const b = bucketOf(env);
  secretOf(env);
  const body = await readBody<{ email?: string; passcode?: string }>(request, 10_000);
  const email = String(body.email ?? '').trim().toLowerCase();
  const passcode = String(body.passcode ?? '');
  if (!email || !passcode || passcode.length > 200) throw new HttpError(400, 'Enter your email and passcode.');
  await assertNotLocked(b, request, email);
  const users = (await db.users(b)).data;
  const user = Object.values(users).find((u) => u.email.toLowerCase() === email);
  let ok = false;
  if (user?.hash && user.salt && user.iters) ok = await verifySecret(passcode, { hash: user.hash, salt: user.salt, iters: user.iters });
  else await verifySecret(passcode, DUMMY).catch(() => false);
  if (!ok || !user) {
    await recordFailure(b, 'u', email);
    await recordFailure(b, 'ip', clientIp(request));
    throw new HttpError(401, GENERIC_LOGIN_ERROR);
  }
  await clearFailures(b, 'u', email);
  return json({ ok: true, user: { id: user.id, role: user.role, tutorialSeen: !!user.tutorialSeenAt } }, 200, { 'Set-Cookie': await setSessionCookie(request, env, user) });
}

export async function logout(request: Request, env: Env) {
  assertSameOriginWrite(request);
  const body = await readBody<{ userId?: unknown }>(request, 4_000).catch(() => ({} as { userId?: unknown }));
  const target = (typeof body.userId === 'string' && body.userId.trim()) || request.headers.get(USER_HEADER)?.trim() || '';
  const headers = new Headers();
  const cookies = parseCookies(request);

  if (target && USER_ID_RE.test(target)) {
    headers.append('Set-Cookie', clearCookie(request, cookieNameFor(target)));
    const legacy = cookies.find(([k]) => k === COOKIE)?.[1];
    if (legacy && env.SESSION_SECRET) {
      const p = await verifyToken<{ u: string }>(legacy, env.SESSION_SECRET);
      if (p?.u === target) headers.append('Set-Cookie', clearCookie(request, COOKIE));
    }
  } else {
    headers.append('Set-Cookie', clearCookie(request, COOKIE));
    for (const [k] of cookies) {
      if (k.startsWith(`${COOKIE}_`)) headers.append('Set-Cookie', clearCookie(request, k));
    }
  }
  return json({ ok: true }, 200, headers);
}

/** Admin creates a one-time invite (also used to reset a forgotten passcode). */
export async function invite(request: Request, env: Env, actor: SessionUser) {
  assertSameOriginWrite(request);
  if (actor.role !== 'admin') throw new HttpError(403, 'Only admins can send invites.');
  const b = bucketOf(env);
  const body = await readBody<{ userId?: string; sendEmail?: boolean }>(request, 10_000);
  const code = inviteCode();
  const h = await hashSecret(normalizeCode(code));
  const expires = new Date(Date.now() + INVITE_DAYS * 86400_000).toISOString();
  const target = await db.updateUsers(b, (users) => {
    const u = users[String(body.userId)];
    if (!u) return null;
    u.invite = { hash: h.hash, salt: h.salt, iters: h.iters, expires };
    return { ...u };
  });
  if (!target) throw new HttpError(404, 'That person does not exist.');
  const origin = body.sendEmail ? resetOrigin(env, 'Invite email') : trustedOrigin(request, env, 'Invites');
  const link = `${origin}/#/join?email=${encodeURIComponent(target.email)}&code=${encodeURIComponent(code)}`;
  let emailed = false;
  if (body.sendEmail) {
    const dir = (await db.directory(b)).data;
    const org = dir?.settings.orgName ?? 'L2L Consulting Team';
    await sendMail(env, {
      to: target.email,
      subject: target.hash ? `Reset your ${org} coaching portal passcode` : `You're invited to the ${org} coaching portal`,
      text: `Hello,\n\n${target.hash ? `An administrator requested a passcode reset for your ${org} coaching portal account.` : `You've been invited to the ${org} coaching portal.`}\n\nSet your passcode here (the link works once and expires in ${INVITE_DAYS} days):\n${link}\n\nOr open ${origin} and choose "Join with invite code". Your invite code is: ${code}\n\nIf you weren't expecting this, you can ignore this email.`,
      replyTo: dir?.settings.supportEmail,
    });
    emailed = true;
  }
  return json({ ok: true, code, link, expires, emailed, email: target.email });
}

/** Request a reset without revealing whether an account exists. */
export async function requestReset(request: Request, env: Env) {
  assertSameOriginWrite(request);
  const b = bucketOf(env);
  secretOf(env);
  const origin = resetOrigin(env);
  if (!mailConfigured(env)) throw new HttpError(503, 'Password reset email is not configured. Contact an administrator.');
  const body = await readBody<{ email?: unknown }>(request, 10_000);
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!isEmail(email)) throw new HttpError(400, 'Enter a valid email address.');
  await limitReset(b, 'request-ip', clientIp(request), 20);
  await limitReset(b, 'request-email', email, 3);
  const token = b64url(randomBytes(32));
  const hash = await sha256(token);
  const expires = new Date(Date.now() + RESET_EXPIRY_MS).toISOString();
  const users = (await db.users(b)).data;
  const user = Object.values(users).find((u) => u.email.toLowerCase() === email && u.hash);
  if (user) {
    const target = await db.updateUsers(b, (all) => {
      const current = all[user.id];
      if (!current?.hash || current.email.toLowerCase() !== email) return false;
      current.reset = { hash, expires };
      return true;
    });
    if (target) {
      const link = `${origin}/#/reset?email=${encodeURIComponent(email)}&token=${encodeURIComponent(token)}`;
      const dir = (await db.directory(b)).data;
      try {
        await sendMail(env, {
          to: email, subject: 'Reset your coaching portal passcode',
          text: `A passcode reset was requested for your coaching portal account.\n\nChoose a new passcode using this link (valid for one hour):\n${link}\n\nIf you did not request this, you can ignore this email. Your current passcode still works.`,
          replyTo: dir?.settings.supportEmail,
        });
      } catch (e) {
        console.error('Password reset email delivery failed.', e instanceof HttpError ? `HTTP ${e.status}` : 'Network or provider error');
      }
    }
  }
  return json({ ok: true });
}

/** Consume a single-use reset token and invalidate existing sessions. */
export async function resetPasscode(request: Request, env: Env) {
  assertSameOriginWrite(request);
  const b = bucketOf(env);
  secretOf(env);
  const body = await readBody<{ email?: unknown; token?: unknown; passcode?: unknown }>(request, 10_000);
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const token = typeof body.token === 'string' ? body.token : '';
  await limitReset(b, 'redeem-ip', clientIp(request), 30);
  if (!isEmail(email) || !/^[A-Za-z0-9_-]{43}$/.test(token)) throw new HttpError(400, 'That reset link is invalid or expired.');
  const hash = await sha256(token);
  const users = (await db.users(b)).data;
  const user = Object.values(users).find((u) => u.email.toLowerCase() === email);
  if (!user?.reset || !timingSafeEqual(hash, user.reset.hash) || !(Date.parse(user.reset.expires) > Date.now())) throw new HttpError(400, 'That reset link is invalid or expired.');
  const passcode = checkPasscode(body.passcode, email);
  const pw = await hashSecret(passcode);
  const updated = await db.updateUsers(b, (all) => {
    const u = all[user.id];
    if (!u?.reset || u.email.toLowerCase() !== email || !timingSafeEqual(hash, u.reset.hash) || !(Date.parse(u.reset.expires) > Date.now())) return null;
    u.hash = pw.hash; u.salt = pw.salt; u.iters = pw.iters; u.sv++;
    delete u.reset; delete u.invite; delete u.magic;
    return { ...u };
  });
  if (!updated) throw new HttpError(400, 'That reset link is invalid or expired.');
  await clearFailures(b, 'u', email);
  return json({ ok: true, user: { id: updated.id, role: updated.role, tutorialSeen: !!updated.tutorialSeenAt } }, 200, { 'Set-Cookie': await setSessionCookie(request, env, updated) });
}


/**
 * Request an email sign-in (magic) link without revealing whether an account exists.
 * Only accounts that have already joined (set a passcode) can use it; the passcode
 * itself keeps working, this is just another way in.
 */
export async function requestMagicLink(request: Request, env: Env) {
  assertSameOriginWrite(request);
  const b = bucketOf(env);
  secretOf(env);
  const origin = resetOrigin(env, 'Email sign-in');
  if (!mailConfigured(env)) throw new HttpError(503, 'Email sign-in is not configured. Contact an administrator.');
  const body = await readBody<{ email?: unknown }>(request, 10_000);
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!isEmail(email)) throw new HttpError(400, 'Enter a valid email address.');
  await limitMagic(b, 'request-ip', clientIp(request), 20);
  await limitMagic(b, 'request-email', email, 3);
  const token = b64url(randomBytes(32));
  const hash = await sha256(token);
  const expires = new Date(Date.now() + MAGIC_EXPIRY_MS).toISOString();
  const users = (await db.users(b)).data;
  const user = Object.values(users).find((u) => u.email.toLowerCase() === email && u.hash);
  if (user) {
    // Remember any still-valid prior link so a delivery failure can restore it instead of
    // leaving the account with a replaced token nobody received.
    const saved = await db.updateUsers(b, (all) => {
      const current = all[user.id];
      if (!current?.hash || current.email.toLowerCase() !== email) return null;
      const previous = current.magic ? { hash: current.magic.hash, expires: current.magic.expires } : null;
      current.magic = { hash, expires };
      return { previous };
    });
    if (saved) {
      const link = `${origin}/#/magic?email=${encodeURIComponent(email)}&token=${encodeURIComponent(token)}`;
      const dir = (await db.directory(b)).data;
      const org = dir?.settings.orgName ?? 'L2L Consulting Team';
      try {
        await sendMail(env, {
          to: email, subject: `Your ${org} coaching portal sign-in link`,
          text: `Here is your sign-in link for the ${org} coaching portal:\n\n${link}\n\nThe link works once and expires in 20 minutes. If you did not ask for it, you can ignore this email — your password still works.`,
          replyTo: dir?.settings.supportEmail,
        });
      } catch (e) {
        await db.updateUsers(b, (all) => {
          const current = all[user.id];
          if (!current || current.magic?.hash !== hash) return; // another request already moved on
          if (saved.previous) current.magic = saved.previous;
          else delete current.magic;
        });
        console.error('Sign-in link email delivery failed.', e instanceof HttpError ? `HTTP ${e.status}` : 'Network or provider error');
      }
    }
  }
  return json({ ok: true });
}

/** Consume a single-use email sign-in link and start the same session passcode sign-in creates. */
export async function redeemMagicLink(request: Request, env: Env) {
  assertSameOriginWrite(request);
  const b = bucketOf(env);
  secretOf(env);
  const body = await readBody<{ email?: unknown; token?: unknown }>(request, 10_000);
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const token = typeof body.token === 'string' ? body.token : '';
  await limitMagic(b, 'redeem-ip', clientIp(request), 30);
  const invalid = () => new HttpError(400, 'That sign-in link is invalid or has expired. Request a new one.');
  if (!isEmail(email) || !/^[A-Za-z0-9_-]{43}$/.test(token)) throw invalid();
  const hash = await sha256(token);
  const users = (await db.users(b)).data;
  const user = Object.values(users).find((u) => u.email.toLowerCase() === email);
  if (!user?.hash || !user.magic || !timingSafeEqual(hash, user.magic.hash) || !(Date.parse(user.magic.expires) > Date.now())) throw invalid();
  const updated = await db.updateUsers(b, (all) => {
    const u = all[user.id];
    if (!u?.hash || !u.magic || u.email.toLowerCase() !== email || !timingSafeEqual(hash, u.magic.hash) || !(Date.parse(u.magic.expires) > Date.now())) return null;
    delete u.magic;
    return { ...u };
  });
  if (!updated) throw invalid();
  await clearFailures(b, 'u', email);
  return json({ ok: true, user: { id: updated.id, role: updated.role, tutorialSeen: !!updated.tutorialSeenAt } }, 200, { 'Set-Cookie': await setSessionCookie(request, env, updated) });
}

export async function join(request: Request, env: Env) {
  assertSameOriginWrite(request);
  const b = bucketOf(env);
  secretOf(env);
  const body = await readBody<{ email?: string; code?: string; passcode?: string }>(request, 10_000);
  const email = String(body.email ?? '').trim().toLowerCase();
  const code = normalizeCode(String(body.code ?? ''));
  if (!email || !code) throw new HttpError(400, 'Enter your email and invite code.');
  await assertNotLocked(b, request, email);
  const users = (await db.users(b)).data;
  const user = Object.values(users).find((u) => u.email.toLowerCase() === email);
  const bad = async () => {
    await recordFailure(b, 'u', email);
    await recordFailure(b, 'ip', clientIp(request));
    throw new HttpError(401, 'That invite code is not valid or has expired. Ask your coach for a new one.');
  };
  if (!user?.invite) { await verifySecret(code, DUMMY).catch(() => false); return bad(); }
  const okCode = await verifySecret(code, user.invite);
  if (!okCode || new Date(user.invite.expires).getTime() < Date.now()) return bad();
  const passcode = checkPasscode(body.passcode, email);
  const pw = await hashSecret(passcode);
  const updated = await db.updateUsers(b, (all) => {
    const u = all[user.id];
    if (!u?.invite || !timingSafeEqual(u.invite.hash, user.invite!.hash)) return null; // already used
    u.hash = pw.hash; u.salt = pw.salt; u.iters = pw.iters; u.sv = (u.sv ?? 0) + 1; delete u.invite; delete u.reset; delete u.magic;
    return { ...u };
  });
  if (!updated) return bad();
  await clearFailures(b, 'u', email);
  return json({ ok: true, user: { id: updated.id, role: updated.role, tutorialSeen: !!updated.tutorialSeenAt } }, 200, { 'Set-Cookie': await setSessionCookie(request, env, updated) });
}

export async function changePasscode(request: Request, env: Env, actor: SessionUser) {
  assertSameOriginWrite(request);
  const b = bucketOf(env);
  const body = await readBody<{ current?: string; next?: string }>(request, 10_000);
  const users = (await db.users(b)).data;
  const me = users[actor.id];
  if (!me?.hash || !me.salt || !me.iters) throw new HttpError(400, 'No passcode set.');
  await assertNotLocked(b, request, me.email);
  if (!(await verifySecret(String(body.current ?? ''), { hash: me.hash, salt: me.salt, iters: me.iters }))) {
    await recordFailure(b, 'u', me.email);
    throw new HttpError(401, 'Your current passcode is not correct.');
  }
  const next = checkPasscode(body.next, me.email);
  const pw = await hashSecret(next);
  const updated = await db.updateUsers(b, (all) => {
    const u = all[actor.id];
    u.hash = pw.hash; u.salt = pw.salt; u.iters = pw.iters; u.sv++; delete u.reset; delete u.invite; delete u.magic;
    return { ...u };
  });
  return json({ ok: true }, 200, { 'Set-Cookie': await setSessionCookie(request, env, updated) });
}

/** Records that this user has completed or dismissed the first-login tutorial. */
export async function markTutorialSeen(request: Request, env: Env, actor: SessionUser) {
  assertSameOriginWrite(request);
  const b = bucketOf(env);
  const at = new Date().toISOString();
  await db.updateUsers(b, (all) => {
    const u = all[actor.id];
    if (u && !u.tutorialSeenAt) u.tutorialSeenAt = at;
  });
  return json({ ok: true, tutorialSeen: true });
}

/**
 * Closes the signed-in client's login without wiping coaching/billing records.
 * Anonymizes their directory profile, detaches them from team programs, completes
 * open solo programs in place, and removes only personal check-ins/actions/tasks
 * plus queued mail. Refuses if they are the last person on a team/cohort program.
 */
export async function deleteAccount(request: Request, env: Env, actor: SessionUser) {
  assertSameOriginWrite(request);
  if (actor.role !== 'client') throw new HttpError(403, 'Only client accounts can be deleted here.');
  const b = bucketOf(env);
  const body = await readBody<{ passcode?: unknown }>(request, 10_000);
  const passcode = typeof body.passcode === 'string' ? body.passcode : '';
  const users = (await db.users(b)).data;
  const me = users[actor.id];
  if (!me?.hash || !me.salt || !me.iters) throw new HttpError(400, 'No password set.');
  await assertNotLocked(b, request, me.email);
  if (!passcode || passcode.length > 200 || !(await verifySecret(passcode, { hash: me.hash, salt: me.salt, iters: me.iters }))) {
    await recordFailure(b, 'u', me.email);
    await recordFailure(b, 'ip', clientIp(request));
    throw new HttpError(401, 'Your current password is not correct.');
  }
  await clearFailures(b, 'u', me.email);

  // Fail fast before any writes when the current roster already blocks deletion.
  const engIds = await listEngagementIds(b);
  for (const id of engIds) {
    const cur = (await readJson<EngagementFile | null>(b, db.engagementKey(id), null)).data;
    if (!cur || !cur.engagement.clientIds.includes(actor.id)) continue;
    const remaining = cur.engagement.clientIds.filter((cid) => cid !== actor.id);
    // Team/cohort type is the source of truth — a one-person roster can still be a team program.
    if (cur.engagement.type !== 'Executive Coaching' && remaining.length === 0) {
      throw new HttpError(409, 'You are the last person on a team program. Ask an L2L admin to close that program before deleting your account.');
    }
  }

  // Engagements first (CAS rechecks type + roster). Profile wipe / credential drop come after so a
  // failed engagement write cannot leave the person signed in with PII already scrubbed.
  for (const id of engIds) {
    const key = db.engagementKey(id);
    const cur = (await readJson<EngagementFile | null>(b, key, null)).data;
    if (!cur || !cur.engagement.clientIds.includes(actor.id)) continue;
    let dropped: string[] = [];
    await update<EngagementFile | null, void>(b, key, () => null, (f) => {
      dropped = [];
      if (!f || !f.engagement.clientIds.includes(actor.id)) return;
      // Their assessment reports go with the account (only the JSON entries here; the PDFs are deleted after the write)
      dropped = stripReportsFor(f, actor.id);
      const remaining = f.engagement.clientIds.filter((cid) => cid !== actor.id);
      // Authoritative check under compare-and-swap: refuse empty team/cohort rosters.
      if (f.engagement.type !== 'Executive Coaching' && remaining.length === 0) {
        throw new HttpError(409, 'You are the last person on a team program. Ask an L2L admin to close that program before deleting your account.');
      }
      if (f.engagement.type === 'Executive Coaching') {
        if (f.engagement.status === 'Active' || f.engagement.status === 'Pre-program' || f.engagement.status === 'Paused') {
          f.engagement.status = 'Completed';
        }
      } else {
        f.engagement.clientIds = remaining;
      }
      f.preTasks = f.preTasks.filter((t) => t.clientId !== actor.id);
      f.checkIns = f.checkIns.filter((ci) => ci.clientId !== actor.id);
      f.actions = f.actions.filter((a) => a.clientId !== actor.id);
      for (const m of f.messages) m.readBy = m.readBy.filter((rid) => rid !== actor.id);
    });
    for (const fid of dropped) await b.delete(fileKey(id, fid));
  }

  const emails = new Set<string>([me.email.toLowerCase()]);
  const dir = (await db.directory(b)).data;
  const directoryEmail = dir?.clients.find((c) => c.id === actor.id)?.email;
  if (directoryEmail) emails.add(directoryEmail.toLowerCase());

  await db.updateOutbox(b, (ob) => {
    const kept = ob.filter((o) => !(o.status === 'queued' && emails.has(o.toEmail.toLowerCase())));
    if (kept.length !== ob.length) ob.splice(0, ob.length, ...kept);
  });

  // Kill login before wiping the directory row. If anonymize fails after this, the account is
  // unusable but PII is still intact for an admin to finish cleanup — never the reverse.
  await removeUser(b, actor.id);

  await db.updateDirectory(b, (d) => {
    const c = d.clients.find((x) => x.id === actor.id);
    if (!c) return;
    // Keep the row (anonymized) so solo engagements still resolve for coaches/billing.
    c.name = 'Former client';
    c.title = '';
    c.email = `deleted+${actor.id}@invalid.local`;
    c.phone = undefined;
    c.portal = undefined;
    c.joined = false;
  });

  const headers = new Headers();
  headers.append('Set-Cookie', clearCookie(request, cookieNameFor(actor.id)));
  const cookies = parseCookies(request);
  const legacy = cookies.find(([k]) => k === COOKIE)?.[1];
  if (legacy && env.SESSION_SECRET) {
    const p = await verifyToken<{ u: string }>(legacy, env.SESSION_SECRET);
    if (p?.u === actor.id) headers.append('Set-Cookie', clearCookie(request, COOKIE));
  }
  return json({ ok: true }, 200, headers);
}

/** Keeps the credential file in step with staff/client records (never touches passcodes). */
export async function syncUser(b: R2Bucket, rec: { id: string; role: Role; email: string }) {
  await db.updateUsers(b, (users) => {
    const u = users[rec.id];
    if (u) {
      // A role change invalidates existing sessions so the new permissions apply immediately
      if (u.role !== rec.role) u.sv++;
      u.role = rec.role;
      if (u.email.toLowerCase() !== rec.email.toLowerCase()) { delete u.reset; delete u.magic; }
      u.email = rec.email.toLowerCase();
    }
    else users[rec.id] = { id: rec.id, role: rec.role, email: rec.email.toLowerCase(), sv: 1, createdAt: new Date().toISOString() };
  });
}
export async function removeUser(b: R2Bucket, id: string) {
  await db.updateUsers(b, (users) => { delete users[id]; });
}
