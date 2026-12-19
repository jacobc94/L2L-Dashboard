import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildSeed, STATE_VERSION } from '../src/data/seed';
import type { AppState } from '../src/types';
import { diffState } from '../src/utils/diff';
import { setBusinessTimezone, setNow } from '../src/utils/dates';
import * as act from '../src/utils/actions';
import { hashSecret } from './crypto';
import { loadFullState } from './db';
import { FakeR2 } from './fakeR2';
import { handle } from './routes';
import { sliceFor } from './scope';
import type { Env, UsersFile } from './types';

const PASS = 'correct horse battery';
const ORIGIN = 'https://portal.test';

let bucket: FakeR2;
let env: Env;

// Wednesday 4 Nov 2026, 10:00 in Los Angeles (PST, UTC-8)
const NOW = new Date('2026-11-04T18:00:00Z');

async function seedBucket(state: AppState) {
  // Real accounts never carry the demo-only passcode field
  const bare = <T extends { accessCode?: string }>(p: T) => { const { accessCode: _a, ...rest } = p; return rest; };
  await bucket.put('directory.json', JSON.stringify({ settings: state.settings, staff: state.staff.map(bare), orgs: state.orgs, clients: state.clients.map(bare), resources: state.resources }));
  for (const e of state.engagements) {
    const f = {
      engagement: e, preTasks: state.preTasks.filter((x) => x.engagementId === e.id), contracts: state.contracts.filter((x) => x.engagementId === e.id),
      sessions: state.sessions.filter((x) => x.engagementId === e.id), checkIns: state.checkIns.filter((x) => x.engagementId === e.id),
      actions: state.actions.filter((x) => x.engagementId === e.id), messages: state.messages.filter((x) => x.engagementId === e.id),
    };
    await bucket.put(`engagements/${e.id}.json`, JSON.stringify(f));
  }
  await bucket.put('outbox.json', JSON.stringify(state.outbox));
  const pw = await hashSecret(PASS);
  const users: UsersFile = {};
  for (const s of state.staff) users[s.id] = { id: s.id, role: s.role, email: s.email, ...pw, sv: 1, createdAt: 'x' };
  for (const c of state.clients) users[c.id] = { id: c.id, role: 'client', email: c.email, ...pw, sv: 1, createdAt: 'x' };
  await bucket.put('users.json', JSON.stringify(users));
}

class Session {
  cookie = '';
  constructor(public email = '') {}
  async call(path: string, init: { method?: string; body?: unknown; headers?: Record<string, string>; csrf?: boolean } = {}) {
    const method = init.method ?? (init.body !== undefined ? 'POST' : 'GET');
    const headers: Record<string, string> = { ...(init.headers ?? {}) };
    if (this.cookie) headers.Cookie = this.cookie;
    if (method === 'POST' && init.csrf !== false) headers['X-Requested-With'] = 'l2l';
    const res = await handle(new Request(ORIGIN + '/api/' + path, { method, headers, body: init.body !== undefined ? JSON.stringify(init.body) : undefined }), env);
    const set = res.headers.get('Set-Cookie');
    if (set) this.cookie = set.split(';')[0];
    const text = await res.text();
    let json: any = null;
    try { json = text ? JSON.parse(text) : null; } catch { /* not json */ }
    return { status: res.status, json, headers: res.headers };
  }
  login = (email: string, passcode = PASS) => this.call('auth/login', { body: { email, passcode } });
  state = async () => (await this.call('state')).json?.state as AppState;
  /** Apply an edit the way the browser does: mutate a local copy and send the record-level diff */
  async edit(fn: (d: AppState) => void) {
    const before = await this.state();
    const after = structuredClone(before);
    fn(after);
    return this.call('mutate', { body: { changes: diffState(before, after) } });
  }
}

async function as(email: string) {
  const s = new Session(email);
  const r = await s.login(email);
  expect(r.status, `login ${email}`).toBe(200);
  return s;
}

const ADMIN = 'lynne@l2l.example';
const COACH = 'jennifer@l2l.example';
const MARIA = 'maria@harborview.example';
const PRIYA = 'priya@brightpath.example';
const TOM = 'tom@brightpath.example';
const DAVID = 'david@summitridge.example';

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  setNow(null);
  setBusinessTimezone('America/Los_Angeles');
  bucket = new FakeR2();
  env = { L2L_BUCKET: bucket, SESSION_SECRET: 'x'.repeat(40), BOOTSTRAP_KEY: 'setup-key-123', APP_URL: ORIGIN, CRON_SECRET: 'cron-secret-xyz' };
  await seedBucket(buildSeed('2026-11-04'));
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('setup & sign-in', () => {
  it('bootstraps the first admin once, only with the setup key', async () => {
    const fresh = new FakeR2();
    env.L2L_BUCKET = fresh;
    const s = new Session();
    expect((await s.call('auth/status')).json.needsBootstrap).toBe(true);
    const body = { name: 'Pat Admin', email: 'pat@l2l.example', passcode: 'a-long-passcode-1' };
    expect((await s.call('auth/bootstrap', { body: { ...body, key: 'wrong' } })).status).toBe(403);
    expect((await s.call('auth/bootstrap', { body: { ...body, key: 'setup-key-123', passcode: 'short' } })).status).toBe(400);
    const ok = await s.call('auth/bootstrap', { body: { ...body, key: 'setup-key-123' } });
    expect(ok.status).toBe(200);
    expect((await s.call('state')).json.state.staff.map((x: any) => x.name)).toEqual(['Pat Admin']);
    expect((await new Session().call('auth/bootstrap', { body: { ...body, email: 'x@y.example', key: 'setup-key-123' } })).status).toBe(409);
    // the stored credential is a hash, never the passcode
    expect(fresh.files.get('users.json')!.text).not.toContain('a-long-passcode-1');
  });

  it('logs in with the right passcode and gives the same generic error for a wrong passcode or unknown email', async () => {
    const a = await new Session().login(MARIA, 'wrong-wrong-wrong');
    const b = await new Session().login('nobody@nowhere.example', PASS);
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect(a.json.error).toBe(b.json.error);
    expect((await new Session().login(MARIA)).status).toBe(200);
  });

  it('locks an account after repeated failures, even for the right passcode', async () => {
    const s = new Session();
    for (let i = 0; i < 5; i++) await s.login(MARIA, 'nope-nope-nope-' + i);
    const locked = await s.login(MARIA);
    expect(locked.status).toBe(429);
  });

  it('rejects state-changing requests without the anti-CSRF header, and forged or tampered cookies', async () => {
    const s = await as(MARIA);
    expect((await s.call('mutate', { body: { changes: [] }, csrf: false })).status).toBe(403);
    const bad = new Session();
    bad.cookie = s.cookie.slice(0, -3) + 'abc';
    expect((await bad.call('state')).status).toBe(401);
    const other = new Session();
    other.cookie = 'l2l_session=' + btoa(JSON.stringify({ u: 'st_lynne', sv: 1, exp: 9999999999 })).replace(/=+$/, '') + '.AAAA';
    expect((await other.call('state')).status).toBe(401);
    expect((await new Session().call('state')).status).toBe(401);
  });

  it('invite flow: admin invites, person sets their own passcode once, code is single-use', async () => {
    const admin = await as(ADMIN);
    await admin.edit((d) => d.clients.push({ id: 'c_new', name: 'Nia New', title: 'CEO', orgId: 'o_harbor', email: 'nia@harborview.example' }));
    const inv = await admin.call('auth/invite', { body: { userId: 'c_new' } });
    expect(inv.status).toBe(200);
    expect(inv.json.code).toMatch(/^[A-Z2-9]{5}-[A-Z2-9]{5}$/);
    const nia = new Session();
    expect((await nia.login('nia@harborview.example')).status).toBe(401); // no passcode yet
    expect((await nia.call('auth/join', { body: { email: 'nia@harborview.example', code: 'AAAAA-AAAAA', passcode: 'a-fine-passcode' } })).status).toBe(401);
    expect((await nia.call('auth/join', { body: { email: 'nia@harborview.example', code: inv.json.code, passcode: 'short' } })).status).toBe(400);
    const ok = await nia.call('auth/join', { body: { email: 'nia@harborview.example', code: inv.json.code.toLowerCase(), passcode: 'a-fine-passcode' } });
    expect(ok.status).toBe(200);
    expect((await nia.state()).clients.find((c) => c.id === 'c_new')?.name).toBe('Nia New');
    expect((await new Session().call('auth/join', { body: { email: 'nia@harborview.example', code: inv.json.code, passcode: 'another-passcode' } })).status).toBe(401);
    expect((await new Session().login('nia@harborview.example', 'a-fine-passcode')).status).toBe(200);
  });

  it('invite codes expire after 7 days; only admins can create them', async () => {
    const admin = await as(ADMIN);
    expect((await (await as(COACH)).call('auth/invite', { body: { userId: 'c_maria' } })).status).toBe(403);
    const inv = await admin.call('auth/invite', { body: { userId: 'c_maria' } });
    vi.setSystemTime(new Date(NOW.getTime() + 8 * 86400_000));
    expect((await new Session().call('auth/join', { body: { email: MARIA, code: inv.json.code, passcode: 'a-fine-passcode' } })).status).toBe(401);
  });

  it('changing a passcode signs out other sessions', async () => {
    const a = await as(MARIA);
    const b = await as(MARIA);
    expect((await a.call('auth/change-passcode', { body: { current: 'wrong-wrong', next: 'a-brand-new-passcode' } })).status).toBe(401);
    expect((await a.call('auth/change-passcode', { body: { current: PASS, next: 'a-brand-new-passcode' } })).status).toBe(200);
    expect((await b.call('state')).status).toBe(401);
    expect((await a.call('state')).status).toBe(200);
  });
});

describe('who can see what', () => {
  it('admin sees everything', async () => {
    const st = await (await as(ADMIN)).state();
    expect(st.engagements).toHaveLength(4);
    expect(st.staff.length).toBeGreaterThanOrEqual(3);
  });

  it('a coach sees only their own engagements and their records', async () => {
    const st = await (await as(COACH)).state();
    expect(st.engagements.map((e) => e.id)).toEqual(['e_team']);
    expect(st.sessions.every((s) => s.engagementId === 'e_team')).toBe(true);
    expect(st.messages.every((m) => m.engagementId === 'e_team')).toBe(true);
    expect(st.outbox.every((o) => o.toEmail.endsWith('brightpath.example') || o.toEmail === COACH)).toBe(true);
  });

  it('a client sees only their own program, never private notes, passcodes or other people\'s data', async () => {
    const st = await (await as(MARIA)).state();
    expect(st.engagements.map((e) => e.id)).toEqual(['e_maria']);
    expect(st.sessions.length).toBeGreaterThan(0);
    expect(st.sessions.some((s) => 'privateNotes' in s)).toBe(false);
    expect(JSON.stringify(st)).not.toContain('Watch for avoidance pattern');
    expect(st.clients.map((c) => c.id)).toEqual(['c_maria']);
    expect(st.staff.every((s) => s.email === '')).toBe(true);
    expect(st.outbox).toEqual([]);
    expect(JSON.stringify(st)).not.toMatch(/accessCode|"hash"|passcode/i);
    expect(st.contracts.every((c) => c.engagementId === 'e_maria')).toBe(true);
  });

  it('team members don\'t see each other\'s check-ins, private tasks or contact details', async () => {
    const st = await (await as(PRIYA)).state();
    expect(st.checkIns.every((c) => c.clientId === 'c_priya')).toBe(true);
    expect(st.preTasks.every((t) => !t.clientId || t.clientId === 'c_priya')).toBe(true);
    expect(st.clients.find((c) => c.id === 'c_tom')?.email).toBe('');
    expect(st.clients.find((c) => c.id === 'c_priya')?.email).toBe(PRIYA);
  });
});

describe('client writes', () => {
  it('can request a session in an open slot; coach can confirm it', async () => {
    const maria = await as(MARIA);
    const slotRes = await maria.edit((d) => act.bookSession(d, { engagementId: 'e_maria', coachId: 'st_lynne', type: 'Coaching Session', mode: 'Zoom', start: '2026-11-09T09:00', durationMin: 60, requestedBy: 'client' }));
    expect(slotRes.status).toBe(200);
    const s = (await maria.state()).sessions.find((x) => x.start === '2026-11-09T09:00')!;
    expect(s.status).toBe('requested');
    const lynne = await as(ADMIN);
    expect((await lynne.edit((d) => act.setSessionStatus(d, s.id, 'scheduled'))).status).toBe(200);
    expect((await maria.state()).sessions.find((x) => x.id === s.id)!.status).toBe('scheduled');
  });

  describe('client page customization', () => {
    it('lets only admins configure pages and keeps layouts scoped to the intended client', async () => {
      const admin = await as(ADMIN);
      const portal = {
        pages: [{ id: 'p_custom', title: 'Private page', sections: [{ id: 'sec_1', type: 'text' as const, heading: 'Hello', text: 'Private content' }] }],
        checkInQuestions: [{ id: 'q_test', label: 'How did it go?', required: true }],
        checkInLabels: { wins: 'What did you accomplish?' },
      };
      expect((await admin.edit((d) => { d.clients.find((c) => c.id === 'c_priya')!.portal = portal; })).status).toBe(200);
      expect((await (await as(PRIYA)).state()).clients.find((c) => c.id === 'c_priya')!.portal).toEqual(portal);
      expect((await (await as(TOM)).state()).clients.find((c) => c.id === 'c_priya')!.portal).toBeUndefined();
      expect((await (await as(COACH)).state()).clients.find((c) => c.id === 'c_priya')!.portal).toEqual(portal);
      expect((await (await as(COACH)).edit((d) => { d.clients.find((c) => c.id === 'c_priya')!.portal = undefined; })).status).toBe(403);
      expect((await (await as(PRIYA)).edit((d) => { d.clients.find((c) => c.id === 'c_priya')!.portal = undefined; })).status).toBe(403);
      expect((await admin.edit((d) => { d.clients.find((c) => c.id === 'c_priya')!.title = 'Updated'; })).status).toBe(200);
      expect((await admin.state()).clients.find((c) => c.id === 'c_priya')!.portal).toEqual(portal);
      expect((await admin.edit((d) => { d.clients.find((c) => c.id === 'c_priya')!.portal!.pages[0].id = 'profile'; })).status).toBe(403);
    });

    it('validates custom answers and preserves their questions when configuration changes', async () => {
      const admin = await as(ADMIN);
      const maria = await as(MARIA);
      expect((await admin.edit((d) => {
        d.clients.find((c) => c.id === 'c_maria')!.portal = {
          pages: [], checkInQuestions: [{ id: 'q_one', label: 'Original question?', required: true }],
          checkInLabels: { wins: 'Original wins prompt?' },
        };
      })).status).toBe(200);
      const base = { engagementId: 'e_maria', clientId: 'c_maria', energy: 4, progress: 4, wins: 'w', challenges: '', focusNext: '', supportNeeded: '', questionLabels: { wins: 'Original wins prompt?' } };
      expect((await maria.edit((d) => act.submitCheckIn(d, base))).status).toBe(403);
      expect((await maria.edit((d) => act.submitCheckIn(d, { ...base, answers: [{ id: 'q_one', question: 'Forged?', answer: 'yes' }] }))).status).toBe(403);
      expect((await maria.edit((d) => act.submitCheckIn(d, { ...base, answers: [{ id: 'q_one', question: 'Original question?', answer: 'yes' }] }))).status).toBe(200);
      expect((await admin.edit((d) => {
        const portal = d.clients.find((c) => c.id === 'c_maria')!.portal!;
        portal.checkInLabels = { wins: 'New wins prompt?' };
        portal.checkInQuestions = [];
      })).status).toBe(200);
      expect((await maria.edit((d) => { d.checkIns.find((c) => c.weekOf === '2026-11-02')!.wins = 'updated'; })).status).toBe(200);
      const record = (await maria.state()).checkIns.find((c) => c.weekOf === '2026-11-02')!;
      expect(record.questionLabels).toEqual({ wins: 'Original wins prompt?' });
      expect(record.answers).toEqual([{ id: 'q_one', question: 'Original question?', answer: 'yes' }]);
      expect((await maria.edit((d) => { d.checkIns.find((c) => c.weekOf === '2026-11-02')!.answers = []; })).status).toBe(403);
    });
  });

  it('cannot book outside availability, inside the notice window, over another booking, or with a different coach', async () => {
    const maria = await as(MARIA);
    const book = (start: string, coachId = 'st_lynne') => maria.edit((d) => act.bookSession(d, { engagementId: 'e_maria', coachId, type: 'Coaching Session', mode: 'Zoom', start, durationMin: 60, requestedBy: 'client' }));
    expect((await book('2026-11-08T03:00')).status).toBe(403); // Sunday 3am
    expect((await book('2026-11-05T09:00')).status).toBe(403); // under 24h notice
    expect((await book('2026-11-09T09:00', 'st_jennifer')).status).toBe(403);
    expect((await book('2026-11-09T09:00')).status).toBe(200);
    // someone else (a different client of the same coach) can't take the same slot
    const david = await as(DAVID);
    const clash = await david.edit((d) => act.bookSession(d, { engagementId: 'e_david', coachId: 'st_lynne', type: 'Consultation', mode: 'Zoom', start: '2026-11-09T09:30', durationMin: 30, requestedBy: 'client' }));
    expect(clash.status).toBe(403);
  });

  it('cannot log hours, write summaries, or edit coach-only fields on a session', async () => {
    const maria = await as(MARIA);
    const r = await maria.edit((d) => { const s = d.sessions.find((x) => x.id === 's_maria_next')!; s.loggedHours = 0; s.status = 'completed'; });
    expect(r.status).toBe(403);
    expect((await maria.edit((d) => { d.sessions.find((x) => x.id === 's_maria_next')!.summary = 'hax'; })).status).toBe(403);
    expect((await maria.edit((d) => { d.sessions.find((x) => x.id === 's_maria_7')!.privateNotes = 'x'; })).status).toBe(403);
    expect((await maria.edit((d) => { d.sessions.find((x) => x.id === 's_maria_next')!.durationMin = 5; })).status).toBe(403);
  });

  it('can cancel their own upcoming session and rate a completed one, but not rate an unfinished one', async () => {
    const maria = await as(MARIA);
    expect((await maria.edit((d) => act.rateSession(d, 's_maria_next', 5, 'great'))).status).toBe(403);
    expect((await maria.edit((d) => act.rateSession(d, 's_maria_7', 4, 'solid'))).status).toBe(200);
    expect((await maria.edit((d) => act.setSessionStatus(d, 's_maria_next', 'cancelled', 'conflict'))).status).toBe(200);
  });

  it('can rate a completed session that has private coach notes, without seeing or wiping those notes', async () => {
    const maria = await as(MARIA);
    expect((await maria.state()).sessions.find((s) => s.id === 's_maria_4')?.privateNotes).toBeUndefined();
    expect((await maria.edit((d) => act.rateSession(d, 's_maria_4', 4, 'helpful'))).status).toBe(200);
    const stored = JSON.parse(bucket.files.get('engagements/e_maria.json')!.text) as { sessions: Array<{ id: string; privateNotes?: string; clientRating?: number }> };
    const session = stored.sessions.find((s) => s.id === 's_maria_4')!;
    expect(session.clientRating).toBe(4);
    expect(session.privateNotes).toMatch(/avoidance pattern/);
  });

  it('cannot touch other engagements, tasks, or contracts they don\'t own', async () => {
    const maria = await as(MARIA);
    const st = await maria.state();
    expect(st.engagements.find((e) => e.id === 'e_team')).toBeUndefined();
    // Forge records for another engagement by hand
    const forged = { c: 'messages', op: 'upsert', record: { id: 'm_forged', engagementId: 'e_team', fromRole: 'client', fromId: 'c_maria', fromName: 'Maria', text: 'hi', at: 'x', readBy: [] } };
    expect((await maria.call('mutate', { body: { changes: [forged] } })).status).toBe(403);
    expect((await maria.call('mutate', { body: { changes: [{ c: 'clients', op: 'upsert', record: { id: 'c_maria', name: 'Hacker', title: '', orgId: 'o_harbor', email: 'h@h.example' } }] } })).status).toBe(403);
    expect((await maria.call('mutate', { body: { changes: [{ c: 'settings', op: 'upsert', record: {} }] } })).status).toBe(403);
    expect((await maria.call('mutate', { body: { changes: [{ c: 'staff', op: 'delete', id: 'st_lynne' }] } })).status).toBe(403);
    expect((await maria.edit((d) => { d.engagements[0].contractedHours = 999; })).status).toBe(403);
    expect((await maria.edit((d) => { d.engagements[0].coachId = 'st_jacob'; })).status).toBe(403);
  });

  it('signs the agreement only as the primary contact, with their exact name, and the server stamps the time', async () => {
    const david = await as(DAVID);
    const sign = (name: string) => david.edit((d) => act.signContract(d, 'ct_david', 'c_david', name));
    expect((await sign('David Chan')).status).toBe(403);
    expect((await david.edit((d) => { const c = d.contracts[0]; c.status = 'signed'; c.signedByName = 'David Chen'; c.signedByClientId = 'c_david'; c.signedAt = '2000-01-01T00:00'; c.fee = 1; })).status).toBe(403);
    expect((await sign('david chen')).status).toBe(200);
    const c = (await david.state()).contracts[0];
    expect(c.status).toBe('signed');
    expect(c.signedAt).toBe('2026-11-04T10:00'); // server time in LA, not whatever the browser sent
    expect((await david.edit((d) => { d.contracts[0].additionalTerms = 'changed'; })).status).toBe(403);
    // only the team's primary contact signs for the team
    const file = JSON.parse(bucket.files.get('engagements/e_team.json')!.text);
    file.contracts[0] = { ...file.contracts[0], status: 'sent', signedAt: undefined, signedByName: undefined, signedByClientId: undefined };
    await bucket.put('engagements/e_team.json', JSON.stringify(file));
    const tom = await as(TOM);
    expect((await tom.edit((d) => act.signContract(d, 'ct_team', 'c_tom', 'Tom Becker'))).status).toBe(403);
    expect((await (await as(PRIYA)).edit((d) => act.signContract(d, 'ct_team', 'c_priya', 'Priya Nair'))).status).toBe(200);
  });

  it('submits a weekly check-in for this week only, as themselves', async () => {
    const maria = await as(MARIA);
    const ci = { engagementId: 'e_maria', clientId: 'c_maria', energy: 4, progress: 4, wins: 'w', challenges: '', focusNext: '', supportNeeded: '' };
    expect((await maria.edit((d) => act.submitCheckIn(d, ci))).status).toBe(200);
    expect((await maria.state()).checkIns.some((c) => c.weekOf === '2026-11-02' && c.wins === 'w')).toBe(true);
    expect((await maria.edit((d) => { d.checkIns.push({ id: 'ci_old', ...ci, weekOf: '2026-10-05', submittedAt: 'x' }); })).status).toBe(403);
    expect((await maria.edit((d) => { d.checkIns.push({ id: 'ci_other', ...ci, clientId: 'c_priya', weekOf: '2026-11-02', submittedAt: 'x' }); })).status).toBe(403);
    expect((await maria.edit((d) => { d.checkIns.find((c) => c.coachResponse)!.coachResponse = 'forged'; })).status).toBe(403);
    expect((await maria.edit((d) => { d.checkIns.push({ id: 'ci_bad', ...ci, energy: 99, weekOf: '2026-11-02', submittedAt: 'x' }); })).status).toBe(403);
  });

  it('messages are always sent as themselves with a server timestamp', async () => {
    const maria = await as(MARIA);
    expect((await maria.edit((d) => act.sendMessage(d, { engagementId: 'e_maria', fromRole: 'client', fromId: 'c_maria', fromName: 'The CEO', text: 'hello' }))).status).toBe(200);
    const m = (await maria.state()).messages.find((x) => x.text === 'hello')!;
    expect(m.fromName).toBe('Maria Alvarez');
    expect(m.at).toBe('2026-11-04T10:00');
    expect((await maria.edit((d) => act.sendMessage(d, { engagementId: 'e_maria', fromRole: 'coach', fromId: 'st_lynne', fromName: 'x', text: 'impersonate' }))).status).toBe(403);
    expect((await maria.edit((d) => { d.messages[0].text = 'rewrite history'; })).status).toBe(403);
    expect((await maria.edit((d) => act.markThreadRead(d, 'e_maria', 'c_maria'))).status).toBe(200);
  });

  it('can tick their own steps and action items, but not coach steps or the contract step before signing', async () => {
    const maria = await as(MARIA);
    const david = await as(DAVID);
    expect((await david.edit((d) => act.setTaskDone(d, d.preTasks.find((t) => t.kind === 'contract')!.id, true))).status).toBe(403);
    expect((await david.edit((d) => act.setTaskDone(d, d.preTasks.find((t) => t.kind === 'assessment')!.id, true))).status).toBe(200);
    expect((await maria.edit((d) => act.toggleAction(d, d.actions.find((a) => a.owner === 'client')!.id))).status).toBe(200);
    expect((await maria.edit((d) => act.toggleAction(d, d.actions.find((a) => a.owner === 'coach')!.id))).status).toBe(403);
  });

  it('can add an action item for themselves only', async () => {
    const maria = await as(MARIA);
    expect((await maria.edit((d) => act.addAction(d, { engagementId: 'e_maria', text: 'Mine', owner: 'client', clientId: 'c_maria' }))).status).toBe(200);
    expect((await maria.edit((d) => act.addAction(d, { engagementId: 'e_maria', text: 'For coach', owner: 'coach' }))).status).toBe(403);
  });

  it('can submit program feedback exactly once, only after completion', async () => {
    const jordan = await as('jordan@harborview.example');
    const fb = { clientId: 'c_jordan', overall: 5, goalsMet: 4, wouldRecommend: 9, highlight: 'x', improve: '', testimonialOk: false };
    expect((await jordan.edit((d) => act.submitCloseout(d, 'e_jordan', fb))).status).toBe(200);
    expect((await jordan.edit((d) => act.submitCloseout(d, 'e_jordan', { ...fb, overall: 1 }))).status).toBe(403);
    expect((await (await as(MARIA)).edit((d) => act.submitCloseout(d, 'e_maria', { ...fb, clientId: 'c_maria' }))).status).toBe(403);
  });

  it('activates a pre-program engagement on the server once signed and all steps are done', async () => {
    const lynne = await as(ADMIN);
    await lynne.edit((d) => { d.engagements.find((e) => e.id === 'e_david')!.startDate = '2026-11-04'; d.preTasks.filter((t) => t.engagementId === 'e_david' && t.assignee === 'coach').forEach((t) => (t.done = true)); });
    const david = await as(DAVID);
    await david.edit((d) => d.preTasks.filter((t) => t.kind !== 'contract').forEach((t) => (t.done = true)));
    expect((await david.state()).engagements[0].status).toBe('Pre-program');
    await david.edit((d) => act.signContract(d, 'ct_david', 'c_david', 'David Chen'));
    await david.edit((d) => act.setTaskDone(d, d.preTasks.find((t) => t.kind === 'contract')!.id, true));
    expect((await david.state()).engagements[0].status).toBe('Active');
  });
});

describe('staff writes', () => {
  it('a coach can log their own session but not another coach\'s, and cannot reassign clients', async () => {
    const jen = await as(COACH);
    expect((await jen.edit((d) => { const s = d.sessions.find((x) => x.id === 's_team_3')!; act.logSession(d, s.id, { hours: 3, summary: 'ok', nextFocus: '', privateNotes: 'p', status: 'completed', actions: [] }); })).status).toBe(200);
    expect((await jen.edit((d) => { d.engagements[0].coachId = 'st_jacob'; })).status).toBe(403);
    // Forging a change to Maria's engagement fails
    const lynneState = await (await as(ADMIN)).state();
    const forged = { c: 'sessions', op: 'upsert', record: { ...lynneState.sessions.find((s) => s.id === 's_maria_next')!, privateNotes: 'x' } };
    expect((await jen.call('mutate', { body: { changes: [forged] } })).status).toBe(403);
  });

  it('staff cannot sign for a client, rate sessions as a client, or edit signed agreements', async () => {
    const lynne = await as(ADMIN);
    expect((await lynne.edit((d) => { const c = d.contracts.find((x) => x.id === 'ct_david')!; c.status = 'signed'; c.signedByName = 'David Chen'; })).status).toBe(403);
    expect((await lynne.edit((d) => { d.sessions.find((x) => x.id === 's_maria_7')!.clientRating = 5; })).status).toBe(403);
    expect((await lynne.edit((d) => { d.contracts.find((x) => x.id === 'ct_maria')!.fee = 1; })).status).toBe(403);
  });

  it('a coach can update only their own availability', async () => {
    const jen = await as(COACH);
    expect((await jen.edit((d) => { d.staff.find((s) => s.id === 'st_jennifer')!.availability.push({ day: 1, start: '09:00', end: '10:00' }); })).status).toBe(200);
    expect((await jen.edit((d) => { d.staff.find((s) => s.id === 'st_lynne')!.availability = []; })).status).toBe(403);
    expect((await jen.edit((d) => { d.staff.find((s) => s.id === 'st_jennifer')!.role = 'admin'; })).status).toBe(403);
    expect((await jen.edit((d) => { d.staff.find((s) => s.id === 'st_jennifer')!.availability.push({ day: 1, start: '11:00', end: '10:00' }); })).status).toBe(403);
  });

  it('admin creates people (credentials are provisioned server-side) and engagements with their checklist and draft contract', async () => {
    const lynne = await as(ADMIN);
    const r = await lynne.edit((d) => {
      d.clients.push({ id: 'c_zed', name: 'Zed Zane', title: 'CTO', orgId: 'o_summit', email: 'zed@summitridge.example' });
      d.engagements.push({ id: 'e_zed', title: 'Executive Coaching — Zed Zane', type: 'Executive Coaching', orgId: 'o_summit', clientIds: ['c_zed'], coachId: 'st_jennifer', status: 'Pre-program', phase: 'Identify', startDate: '2026-12-01', endDate: '2027-06-01', contractedHours: 12, goals: [], checkInDay: 1 });
      act.createEngagementScaffold(d, 'e_zed');
    });
    expect(r.status).toBe(200);
    const st = await lynne.state();
    expect(st.preTasks.filter((t) => t.engagementId === 'e_zed').length).toBeGreaterThanOrEqual(4);
    expect(st.contracts.find((c) => c.engagementId === 'e_zed')!.status).toBe('draft');
    expect(JSON.parse(bucket.files.get('users.json')!.text).c_zed).toMatchObject({ role: 'client', email: 'zed@summitridge.example' });
    // the new person can't sign in until invited, and the coach sees the engagement
    expect((await new Session().login('zed@summitridge.example')).status).toBe(401);
    expect((await (await as(COACH)).state()).engagements.map((e) => e.id)).toContain('e_zed');
    // duplicate emails are refused
    expect((await lynne.edit((d) => d.clients.push({ id: 'c_dup', name: 'Dup', title: '', orgId: 'o_summit', email: 'ZED@summitridge.example' }))).status).toBe(403);
  });

  it('lets coaches book new clients into their groups or a new individual engagement', async () => {
    const coach = await as(COACH);
    const client = { id: 'c_booking', name: 'New Client', email: 'new-client@example.com', orgId: 'o_bright', title: '' };
    const book = (d: Awaited<ReturnType<typeof coach.state>>, engagementId: string, start: string) => act.bookSession(d, {
      engagementId, coachId: 'st_jennifer', type: 'Consultation', mode: 'Zoom', start, durationMin: 30, requestedBy: 'coach',
    });
    expect((await coach.edit((d) => {
      d.clients.push(client);
      d.engagements.find((item) => item.id === 'e_team')!.clientIds.push(client.id);
      book(d, 'e_team', '2026-12-10T09:00');
    })).status).toBe(200);
    expect((await coach.edit((d) => {
      d.engagements.find((item) => item.id === 'e_team')!.clientIds.reverse();
    })).status).toBe(403);
    expect((await coach.edit((d) => {
      d.clients.find((item) => item.id === client.id)!.name = 'Changed';
    })).status).toBe(403);
    expect((await coach.edit((d) => {
      d.engagements.push({
        id: 'e_booking', title: 'Executive Coaching — New Client', type: 'Executive Coaching',
        clientIds: [client.id], orgId: client.orgId, coachId: 'st_jennifer', status: 'Pre-program',
        phase: 'Identify', startDate: '2026-12-11', endDate: '2027-06-11', contractedHours: 16, goals: [], checkInDay: 1,
      });
      act.createEngagementScaffold(d, 'e_booking');
      book(d, 'e_booking', '2026-12-11T09:00');
    })).status).toBe(200);
    const state = await coach.state();
    expect(state.engagements.find((item) => item.id === 'e_team')!.clientIds).toContain(client.id);
    expect(state.sessions.find((item) => item.engagementId === 'e_booking')?.status).toBe('scheduled');
  });

  it('removing a coach requires handing over their clients first; their login stops working', async () => {
    const lynne = await as(ADMIN);
    expect((await lynne.edit((d) => { d.staff = d.staff.filter((s) => s.id !== 'st_jennifer'); })).status).toBe(403);
    const jen = await as(COACH);
    expect((await lynne.edit((d) => { act.removeStaff(d, 'st_jennifer', 'st_lynne'); })).status).toBe(200);
    expect((await jen.call('state')).status).toBe(401);
    expect((await new Session().login(COACH)).status).toBe(401);
    expect((await lynne.state()).engagements.find((e) => e.id === 'e_team')!.coachId).toBe('st_lynne');
  });

  it('refuses to remove yourself or the last admin, or to demote yourself', async () => {
    const lynne = await as(ADMIN);
    expect((await lynne.call('mutate', { body: { changes: [{ c: 'staff', op: 'delete', id: 'st_lynne' }] } })).status).toBe(403);
    expect((await lynne.edit((d) => { d.staff.find((s) => s.id === 'st_lynne')!.role = 'coach'; })).status).toBe(403);
  });

  it('promoting a coach to admin takes effect on their next request', async () => {
    const jen = await as(COACH);
    expect((await jen.state()).engagements).toHaveLength(1);
    await (await as(ADMIN)).edit((d) => { d.staff.find((s) => s.id === 'st_jennifer')!.role = 'admin'; });
    expect((await jen.call('state')).status).toBe(401); // old session invalidated; sign in again for the new role
    expect((await (await as(COACH)).state()).engagements).toHaveLength(4);
  });

  it('settings and resources are admin-only, and links must be http(s)', async () => {
    const lynne = await as(ADMIN);
    expect((await lynne.edit((d) => { d.settings.bookingWindowDays = 14; })).status).toBe(200);
    expect((await lynne.edit((d) => { d.settings.bookingWindowDays = -3; })).status).toBe(403);
    expect((await lynne.edit((d) => d.resources.push({ id: 'r_x', title: 'x', description: '', category: 'Worksheet', url: 'javascript:alert(1)' }))).status).toBe(403);
    expect((await lynne.edit((d) => d.resources.push({ id: 'r_y', title: 'y', description: '', category: 'Worksheet', url: 'https://user:pass@evil.example/x' }))).status).toBe(403);
    expect((await (await as(COACH)).edit((d) => { d.settings.bookingWindowDays = 99; })).status).toBe(403);
  });
});

describe('profiles', () => {
  it('a coach can edit their own profile details but not their email, role or anyone else\'s profile', async () => {
    const jen = await as(COACH);
    expect((await jen.edit((d) => { Object.assign(d.staff.find((s) => s.id === 'st_jennifer')!, { name: 'Jennifer J. Jacobson', title: 'Lead Coach', credentials: 'BCC', bio: 'Hello.', timezone: 'Eastern Time' }); })).status).toBe(200);
    expect((await (await as(COACH)).state()).staff.find((s) => s.id === 'st_jennifer')).toMatchObject({ name: 'Jennifer J. Jacobson', title: 'Lead Coach', credentials: 'BCC', bio: 'Hello.', timezone: 'Eastern Time', role: 'coach', email: COACH });
    expect((await jen.edit((d) => { d.staff.find((s) => s.id === 'st_jennifer')!.email = 'new@l2l.example'; })).status).toBe(403);
    expect((await jen.edit((d) => { d.staff.find((s) => s.id === 'st_jennifer')!.name = ''; })).status).toBe(403);
    expect((await jen.edit((d) => { d.staff.find((s) => s.id === 'st_lynne')!.name = 'Hacked'; })).status).toBe(403);
    expect(JSON.parse(bucket.files.get('users.json')!.text).st_jennifer.email).toBe(COACH);
  });

  it('a client can edit their own name, title and phone, but not email, organization or anyone else', async () => {
    const maria = await as(MARIA);
    expect((await maria.edit((d) => { Object.assign(d.clients.find((c) => c.id === 'c_maria')!, { name: 'Maria L. Alvarez', title: 'SVP Operations', phone: '(555) 999-0000' }); })).status).toBe(200);
    expect((await (await as(MARIA)).state()).clients.find((c) => c.id === 'c_maria')).toMatchObject({ name: 'Maria L. Alvarez', title: 'SVP Operations', phone: '(555) 999-0000', email: MARIA, orgId: 'o_harbor' });
    expect((await maria.edit((d) => { d.clients.find((c) => c.id === 'c_maria')!.email = 'x@y.example'; })).status).toBe(403);
    expect((await maria.edit((d) => { d.clients.find((c) => c.id === 'c_maria')!.orgId = 'o_bright'; })).status).toBe(403);
    expect((await maria.edit((d) => { d.clients.find((c) => c.id === 'c_maria')!.name = ''; })).status).toBe(403);
    const priya = await as(PRIYA);
    expect((await priya.edit((d) => { d.clients.find((c) => c.id === 'c_tom')!.name = 'Hacked'; })).status).toBe(403);
  });

  it('an admin can edit anyone\'s profile, including their own email, and the sign-in follows', async () => {
    const lynne = await as(ADMIN);
    expect((await lynne.edit((d) => { d.clients.find((c) => c.id === 'c_maria')!.email = 'maria.new@harborview.example'; })).status).toBe(200);
    expect(JSON.parse(bucket.files.get('users.json')!.text).c_maria.email).toBe('maria.new@harborview.example');
    expect((await new Session().login(MARIA)).status).toBe(401);
    expect((await new Session().login('maria.new@harborview.example')).status).toBe(200);
    expect((await lynne.edit((d) => { d.staff.find((s) => s.id === 'st_lynne')!.title = 'Founder'; })).status).toBe(200);
  });

  it('admins can rename, add and delete an unused organization, but not one that still has clients or programs', async () => {
    const lynne = await as(ADMIN);
    expect((await lynne.edit((d) => { d.orgs.find((o) => o.id === 'o_summit')!.name = 'Summit Ridge Health System'; })).status).toBe(200);
    expect((await lynne.state()).orgs.find((o) => o.id === 'o_summit')!.name).toBe('Summit Ridge Health System');
    expect((await lynne.edit((d) => { d.orgs.push({ id: 'o_empty', name: 'Empty Co' }); })).status).toBe(200);
    expect((await lynne.edit((d) => { d.orgs = d.orgs.filter((o) => o.id !== 'o_empty'); })).status).toBe(200);
    expect((await lynne.state()).orgs.some((o) => o.id === 'o_empty')).toBe(false);
    expect((await lynne.edit((d) => { d.orgs = d.orgs.filter((o) => o.id !== 'o_bright'); })).status).toBe(403);
    expect((await (await as(COACH)).edit((d) => { d.orgs.push({ id: 'o_x', name: 'X' }); })).status).toBe(403);
  });

  it('admins can delete a client who is in no program (their login stops), but not one who is', async () => {
    const lynne = await as(ADMIN);
    await lynne.edit((d) => { d.clients.push({ id: 'c_zed', name: 'Zed Zane', title: 'CTO', orgId: 'o_summit', email: 'zed@summitridge.example' }); });
    expect((await lynne.edit((d) => { d.clients = d.clients.filter((c) => c.id !== 'c_maria'); })).status).toBe(403);
    expect((await lynne.edit((d) => { d.clients = d.clients.filter((c) => c.id !== 'c_zed'); })).status).toBe(200);
    expect((await lynne.state()).clients.some((c) => c.id === 'c_zed')).toBe(false);
    expect(JSON.parse(bucket.files.get('users.json')!.text).c_zed).toBeUndefined();
    expect((await (await as(COACH)).call('mutate', { body: { changes: [{ c: 'clients', op: 'delete', id: 'c_tom' }] } })).status).toBe(403);
  });
});

describe('concurrency', () => {
  it('two people changing different records in the same engagement both succeed', async () => {
    const lynne = await as(ADMIN);
    const maria = await as(MARIA);
    // Maria's write lands between Lynne's read and write of the same file
    bucket.beforePut = (key) => {
      if (key !== 'engagements/e_maria.json') return;
      const f = JSON.parse(bucket.files.get(key)!.text);
      f.messages.push({ id: 'm_race', engagementId: 'e_maria', fromRole: 'client', fromId: 'c_maria', fromName: 'Maria Alvarez', text: 'racing', at: 'x', readBy: [] });
      bucket.files.set(key, { text: JSON.stringify(f), etag: 'raced' });
    };
    expect((await lynne.edit((d) => { d.engagements.find((e) => e.id === 'e_maria')!.goals[0].progress = 80; })).status).toBe(200);
    const st = await maria.state();
    expect(st.messages.some((m) => m.id === 'm_race')).toBe(true);
    expect(st.engagements[0].goals[0].progress).toBe(80);
  });
});

describe('state endpoint', () => {
  it('supports conditional requests so idle polling is cheap', async () => {
    const maria = await as(MARIA);
    const first = await maria.call('state');
    const etag = first.headers.get('ETag')!;
    expect(etag).toBeTruthy();
    expect((await maria.call('state', { headers: { 'If-None-Match': etag } })).status).toBe(304);
    await maria.edit((d) => act.sendMessage(d, { engagementId: 'e_maria', fromRole: 'client', fromId: 'c_maria', fromName: 'x', text: 'change' }));
    expect((await maria.call('state', { headers: { 'If-None-Match': etag } })).status).toBe(200);
  });

  it('only admins can export everything', async () => {
    expect((await (await as(MARIA)).call('export')).status).toBe(403);
    expect((await (await as(ADMIN)).call('export')).status).toBe(200);
  });
});

describe('email', () => {
  const sendSpy = () => vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ id: 'x' }), { status: 200 }));

  it('is unavailable until Resend is configured', async () => {
    const lynne = await as(ADMIN);
    await lynne.edit((d) => d.outbox.push({ id: 'em_1', kind: 'custom', toName: 'Maria', toEmail: MARIA, subject: 's', body: 'b', createdAt: 'x', status: 'queued' }));
    expect((await lynne.call('email/send', { body: { ids: ['em_1'] } })).status).toBe(503);
  });

  describe('self-service passcode reset', () => {
    const configured = () => { env.RESEND_API_KEY = 're_test'; env.MAIL_FROM = 'notifications@mail.l2lconsultingteam.com'; };
    const request = (email: string) => new Session().call('auth/request-reset', { body: { email } });
    const tokenFrom = (init: RequestInit) => {
      const body = JSON.parse(init.body as string) as { text: string };
      const link = body.text.split('\n').find((line) => line.startsWith(ORIGIN + '/#/reset?'))!;
      return new URLSearchParams(new URL(link).hash.split('?')[1]).get('token')!;
    };

    it('emails a single-use link, changes the passcode, and invalidates existing sessions', async () => {
      configured();
      const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 200 }));
      const old = await as(MARIA);
      expect((await request(MARIA)).status).toBe(200);
      const token = tokenFrom(spy.mock.calls[0][1]!);
      const sent = JSON.parse(spy.mock.calls[0][1]!.body as string);
      expect(sent.from).toBe('notifications@mail.l2lconsultingteam.com');
      expect(spy.mock.calls[0][1]!.headers).toMatchObject({ Authorization: 'Bearer re_test' });
      expect((await new Session().login(MARIA)).status).toBe(200);
      expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(bucket.files.get('users.json')!.text).not.toContain(token);
      const reset = new Session();
      expect((await reset.call('auth/reset', { body: { email: MARIA, token, passcode: 'new passcode 123' } })).status).toBe(200);
      expect((await reset.call('state')).status).toBe(200);
      expect((await old.call('state')).status).toBe(401);
      expect((await new Session().login(MARIA, 'new passcode 123')).status).toBe(200);
      expect((await new Session().call('auth/reset', { body: { email: MARIA, token, passcode: 'another passcode 123' } })).status).toBe(400);
    });

    it('gives the same response for unknown accounts and provider failures', async () => {
      configured();
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"message":"rejected"}', { status: 403 }));
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      const known = await request(MARIA);
      const unknown = await request('unknown@example.com');
      expect(known.status).toBe(200);
      expect(unknown.status).toBe(200);
      expect(known.json).toEqual(unknown.json);
      expect(log).toHaveBeenCalled();
      expect((await new Session().login(MARIA)).status).toBe(200);
    });

    it('rejects expired links and invalidates reset links on a passcode change', async () => {
      configured();
      const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 200 }));
      await request(MARIA);
      const expired = tokenFrom(spy.mock.calls[0][1]!);
      vi.setSystemTime(new Date(NOW.getTime() + 60 * 60_000));
      expect((await new Session().call('auth/reset', { body: { email: MARIA, token: expired, passcode: 'new passcode 123' } })).status).toBe(400);
      spy.mockClear();
      await request(MARIA);
      const token = tokenFrom(spy.mock.calls[0][1]!);
      const user = await as(MARIA);
      expect((await user.call('auth/change-passcode', { body: { current: PASS, next: 'different passcode' } })).status).toBe(200);
      expect((await new Session().call('auth/reset', { body: { email: MARIA, token, passcode: 'new passcode 123' } })).status).toBe(400);
    });

    it('requires configured mail and a trusted public URL and rate limits requests', async () => {
      expect((await request(MARIA)).status).toBe(503);
      configured();
      env.APP_URL = '';
      expect((await request(MARIA)).status).toBe(503);
      env.APP_URL = 'https://attacker.example/#fragment';
      expect((await request(MARIA)).status).toBe(503);
      env.APP_URL = ORIGIN;
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 200 }));
      for (let i = 0; i < 3; i++) expect((await request(MARIA)).status).toBe(200);
      expect((await request(MARIA)).status).toBe(429);
    });
  });

  describe('email sign-in (magic) link', () => {
    const configured = () => { env.RESEND_API_KEY = 're_test'; env.MAIL_FROM = 'notifications@mail.l2lconsultingteam.com'; };
    const request = (email: string) => new Session().call('auth/request-magic-link', { body: { email } });
    const redeem = (email: string, token: string) => new Session().call('auth/magic-link', { body: { email, token } });
    const tokenFrom = (init: RequestInit) => {
      const body = JSON.parse(init.body as string) as { text: string };
      const link = body.text.split('\n').find((line) => line.startsWith(ORIGIN + '/#/magic?'))!;
      return new URLSearchParams(new URL(link).hash.split('?')[1]).get('token')!;
    };

    it('emails a single-use link that signs in with the usual session, and the passcode still works', async () => {
      configured();
      const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 200 }));
      expect((await request(MARIA)).status).toBe(200);
      expect(spy).toHaveBeenCalledTimes(1);
      const sent = JSON.parse(spy.mock.calls[0][1]!.body as string);
      expect(sent.to).toEqual([MARIA]);
      const token = tokenFrom(spy.mock.calls[0][1]!);
      expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(bucket.files.get('users.json')!.text).not.toContain(token); // only its hash is stored
      const s = new Session();
      const ok = await s.call('auth/magic-link', { body: { email: MARIA, token } });
      expect(ok.status).toBe(200);
      expect(ok.json.user.role).toBe('client');
      expect((await s.call('state')).status).toBe(200);
      expect((await redeem(MARIA, token)).status).toBe(400); // single use
      expect((await new Session().login(MARIA)).status).toBe(200); // passcode login unchanged
    });

    it('gives the same response for unknown accounts, sends them nothing, and rejects their tokens the same way', async () => {
      configured();
      const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 200 }));
      const known = await request(MARIA);
      const unknown = await request('unknown@example.com');
      expect(known.status).toBe(200);
      expect(unknown.status).toBe(200);
      expect(unknown.json).toEqual(known.json);
      expect(spy).toHaveBeenCalledTimes(1); // only Maria was emailed
      const bogus = 'A'.repeat(43);
      const badKnown = await redeem(MARIA, bogus);
      const badUnknown = await redeem('unknown@example.com', bogus);
      expect(badKnown.status).toBe(400);
      expect(badUnknown.status).toBe(400);
      expect(badUnknown.json).toEqual(badKnown.json);
    });

    it('keeps a prior sign-in link working when a later email fails to send', async () => {
      configured();
      const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 200 }));
      expect((await request(MARIA)).status).toBe(200);
      const prior = tokenFrom(spy.mock.calls[0][1]!);
      spy.mockResolvedValue(new Response(JSON.stringify({ message: 'provider down' }), { status: 503 }));
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      expect((await request(MARIA)).status).toBe(200); // anti-enumeration: same shape
      expect(log).toHaveBeenCalled();
      const s = new Session();
      expect((await s.call('auth/magic-link', { body: { email: MARIA, token: prior } })).status).toBe(200);
      expect((await s.call('state')).status).toBe(200);
    });

    it('does not leave an undelivered token when the first sign-in email fails', async () => {
      configured();
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ message: 'rejected' }), { status: 403 }));
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      expect((await request(MARIA)).status).toBe(200);
      expect(log).toHaveBeenCalled();
      const users = JSON.parse(bucket.files.get('users.json')!.text) as Record<string, { magic?: unknown }>;
      expect(users.c_maria.magic).toBeUndefined();
    });

    it('rejects expired links, requires configured mail and a trusted public URL, and rate limits requests', async () => {
      expect((await request(MARIA)).status).toBe(503); // mail not configured yet
      configured();
      env.APP_URL = 'https://attacker.example/#fragment';
      expect((await request(MARIA)).status).toBe(503);
      env.APP_URL = ORIGIN;
      const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 200 }));
      expect((await request(MARIA)).status).toBe(200);
      const token = tokenFrom(spy.mock.calls[0][1]!);
      vi.setSystemTime(new Date(NOW.getTime() + 20 * 60_000));
      expect((await redeem(MARIA, token)).status).toBe(400); // expired at 20 minutes
      // rate limit: 3 requests per email per 15-minute window (the clock move above started a fresh window)
      expect((await request(MARIA)).status).toBe(200);
      expect((await request(MARIA)).status).toBe(200);
      expect((await request(MARIA)).status).toBe(200);
      expect((await request(MARIA)).status).toBe(429);
    });
  });

  it('sends queued mail through Resend, only to known people, and marks it sent', async () => {
    env.RESEND_API_KEY = 're_test'; env.MAIL_FROM = 'L2L <coaching@example.com>';
    const spy = sendSpy();
    const lynne = await as(ADMIN);
    await lynne.edit((d) => d.outbox.push({ id: 'em_1', kind: 'custom', toName: 'Maria', toEmail: MARIA, subject: 'Hello', body: 'Body', createdAt: 'x', status: 'queued' }));
    // can't queue mail to a stranger (no open relay)
    expect((await lynne.edit((d) => d.outbox.push({ id: 'em_2', kind: 'custom', toName: 'Eve', toEmail: 'eve@evil.example', subject: 's', body: 'b', createdAt: 'x', status: 'queued' }))).status).toBe(403);
    const r = await lynne.call('email/send', { body: { ids: ['em_1'] } });
    expect(r.status).toBe(200);
    expect(r.json.results).toEqual([{ id: 'em_1', ok: true }]);
    const sent = JSON.parse((spy.mock.calls[0][1] as RequestInit).body as string);
    expect(sent).toMatchObject({ from: 'L2L <coaching@example.com>', to: [MARIA], subject: 'Hello' });
    expect((await lynne.state()).outbox.find((o) => o.id === 'em_1')!.status).toBe('sent');
    expect(spy).toHaveBeenCalledTimes(1);
    // sending twice doesn't resend
    await lynne.call('email/send', { body: { ids: ['em_1'] } });
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('coaches can only send mail for their own clients; clients can\'t send at all', async () => {
    env.RESEND_API_KEY = 're_test'; env.MAIL_FROM = 'x@example.com';
    const spy = sendSpy();
    const lynne = await as(ADMIN);
    await lynne.edit((d) => d.outbox.push({ id: 'em_m', kind: 'custom', toName: 'Maria', toEmail: MARIA, subject: 's', body: 'b', createdAt: 'x', status: 'queued' }));
    const jen = await as(COACH);
    expect((await jen.call('email/send', { body: { ids: ['em_m'] } })).json.results).toEqual([]);
    expect(spy).not.toHaveBeenCalled();
    expect((await (await as(MARIA)).call('email/send', { body: { ids: ['em_m'] } })).status).toBe(403);
  });

  it('keeps mail queued and reports the error if the provider rejects it', async () => {
    env.RESEND_API_KEY = 're_test'; env.MAIL_FROM = 'x@example.com';
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ message: 'domain not verified' }), { status: 403 }));
    const lynne = await as(ADMIN);
    await lynne.edit((d) => d.outbox.push({ id: 'em_1', kind: 'custom', toName: 'Maria', toEmail: MARIA, subject: 's', body: 'b', createdAt: 'x', status: 'queued' }));
    const r = await lynne.call('email/send', { body: { ids: ['em_1'] } });
    expect(r.json.results[0]).toMatchObject({ ok: false });
    expect(r.json.results[0].error).toContain('domain not verified');
    expect((await lynne.state()).outbox.find((o) => o.id === 'em_1')!.status).toBe('queued');
  });

  it('can email an invite when asked', async () => {
    env.RESEND_API_KEY = 're_test'; env.MAIL_FROM = 'x@example.com';
    const spy = sendSpy();
    const r = await (await as(ADMIN)).call('auth/invite', { body: { userId: 'c_maria', sendEmail: true } });
    expect(r.json.emailed).toBe(true);
    const sent = JSON.parse((spy.mock.calls[0][1] as RequestInit).body as string);
    expect(sent.to).toEqual([MARIA]);
    expect(sent.text).toContain(`${ORIGIN}/#/join?email=`);
  });

  describe('scheduled job', () => {
    const cron = (token = 'cron-secret-xyz') => new Session().call('cron/run', { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'X-Requested-With': 'l2l' }, body: {} });

    it('requires the bearer secret', async () => {
      expect((await cron('nope')).status).toBe(401);
      env.CRON_SECRET = undefined;
      expect((await cron()).status).toBe(401);
    });

    it('queues due reminders once, but only emails them if automatic sending is on', async () => {
      env.RESEND_API_KEY = 're_test'; env.MAIL_FROM = 'x@example.com';
      const spy = sendSpy();
      const first = await cron();
      expect(first.json.queued).toBeGreaterThan(0);
      expect(first.json.sent).toBe(0);
      expect(spy).not.toHaveBeenCalled();
      expect((await cron()).json.queued).toBe(0); // deduped

      const lynne = await as(ADMIN);
      await lynne.edit((d) => { d.settings.autoSendReminders = true; });
      const third = await cron();
      expect(third.json.sent).toBeGreaterThan(0);
      expect(spy).toHaveBeenCalled();
      const to = spy.mock.calls.map((c) => JSON.parse((c[1] as RequestInit).body as string).to[0]);
      expect(to.every((a: string) => /\.example$/.test(a))).toBe(true);
      // links in the emails use the configured public URL, not a browser origin
      expect(spy.mock.calls.some((c) => (JSON.parse((c[1] as RequestInit).body as string).text as string).includes(ORIGIN + '/#/'))).toBe(true);
    });

    it('queues the weekly digest only on the configured weekday', async () => {
      const lynne = await as(ADMIN);
      await lynne.edit((d) => { d.settings.weeklyDigestDay = 3; }); // Wednesday = today
      await cron();
      expect((await lynne.state()).outbox.some((o) => o.kind === 'weekly-digest')).toBe(true);
      const other = new FakeR2(); env.L2L_BUCKET = other; bucket = other as FakeR2;
      await seedBucket(buildSeed('2026-11-04'));
      const l2 = await as(ADMIN);
      await l2.edit((d) => { d.settings.weeklyDigestDay = 5; });
      await cron();
      expect((await l2.state()).outbox.some((o) => o.kind === 'weekly-digest')).toBe(false);
    });
  });
});

describe('storage layout', () => {
  it('never puts credentials in the data files the browser can receive', async () => {
    const full = await loadFullState(bucket, STATE_VERSION);
    expect(JSON.stringify(full)).not.toMatch(/"hash"|"salt"|passcode/);
  });

  it('matches coach outbox emails case-insensitively in sliceFor', async () => {
    const full = await loadFullState(bucket, STATE_VERSION);
    const coach = full!.staff.find((s) => s.role === 'coach')!;
    full!.outbox.push({
      id: 'em_case', kind: 'custom', toName: coach.name, toEmail: coach.email.toUpperCase(),
      subject: 'Hi', body: 'Test', createdAt: '2026-11-04T10:00', status: 'queued',
    });
    const sliced = sliceFor(full!, { id: coach.id, role: 'coach' });
    expect(sliced.outbox.some((o) => o.id === 'em_case')).toBe(true);
  });

  it('tracks per-user first-login tutorial completion across state and login calls', async () => {
    const maria = await as(MARIA);
    const initial = await maria.call('state');
    expect(initial.json.user.tutorialSeen).toBe(false);

    // Requires CSRF header on POST
    expect((await maria.call('auth/tutorial', { body: {}, csrf: false })).status).toBe(403);

    const marked = await maria.call('auth/tutorial', { body: {} });
    expect(marked.status).toBe(200);
    expect(marked.json.tutorialSeen).toBe(true);

    // Persisted on subsequent /api/state and fresh login
    expect((await maria.call('state')).json.user.tutorialSeen).toBe(true);
    const mariaAgain = await as(MARIA);
    expect((await mariaAgain.call('auth/status')).json.user.tutorialSeen).toBe(true);

    // Does not affect other accounts (e.g., admin first login is still false)
    const admin = await as(ADMIN);
    expect((await admin.call('state')).json.user.tutorialSeen).toBe(false);
  });

  it('supports multiple accounts simultaneously in the same browser cookie jar via X-L2L-User', async () => {
    const jar = new Map<string, string>();
    const browserCall = async (path: string, init: { method?: string; body?: unknown; userId?: string } = {}) => {
      const method = init.method ?? (init.body !== undefined ? 'POST' : 'GET');
      const headers: Record<string, string> = {};
      if (jar.size) headers.Cookie = [...jar.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
      if (init.userId) headers['X-L2L-User'] = init.userId;
      if (method === 'POST') headers['X-Requested-With'] = 'l2l';
      const res = await handle(new Request(ORIGIN + '/api/' + path, { method, headers, body: init.body !== undefined ? JSON.stringify(init.body) : undefined }), env);
      const setCookies = typeof res.headers.getSetCookie === 'function'
        ? res.headers.getSetCookie()
        : res.headers.get('Set-Cookie') ? [res.headers.get('Set-Cookie')!] : [];
      for (const sc of setCookies) {
        const pair = sc.split(';')[0];
        const eq = pair.indexOf('=');
        const name = pair.slice(0, eq);
        const val = pair.slice(eq + 1);
        if (!val || sc.includes('Max-Age=0')) jar.delete(name);
        else jar.set(name, val);
      }
      const text = await res.text();
      return { status: res.status, json: text ? JSON.parse(text) : null };
    };

    // Tab 1 signs in as Admin, Tab 2 signs in as Maria (Client) in the same browser
    expect((await browserCall('auth/login', { body: { email: ADMIN, passcode: PASS } })).status).toBe(200);
    expect((await browserCall('auth/login', { body: { email: MARIA, passcode: PASS } })).status).toBe(200);
    expect(jar.size).toBe(2);

    // auth/status reports both active accounts
    const st = await browserCall('auth/status');
    expect(st.json.accounts.map((a: any) => a.id).sort()).toEqual(['c_maria', 'st_lynne']);
    // Ambiguous request without X-L2L-User does not guess between multiple sessions
    expect((await browserCall('state')).status).toBe(401);

    // Each tab sees only its own scoped data when sending X-L2L-User
    const adminState = await browserCall('state', { userId: 'st_lynne' });
    const mariaState = await browserCall('state', { userId: 'c_maria' });
    expect(adminState.status).toBe(200);
    expect(adminState.json.user.id).toBe('st_lynne');
    expect(adminState.json.state.clients.length).toBeGreaterThan(1);
    expect(mariaState.status).toBe(200);
    expect(mariaState.json.user.id).toBe('c_maria');
    expect(mariaState.json.state.clients.map((c: any) => c.id)).toEqual(['c_maria']);

    // Forged cookie name/user mismatch is rejected
    const mariaToken = jar.get('l2l_session_c_maria')!;
    const spoofed = await handle(new Request(ORIGIN + '/api/state', {
      headers: { Cookie: `l2l_session_st_lynne=${mariaToken}`, 'X-L2L-User': 'st_lynne' },
    }), env);
    expect(spoofed.status).toBe(401);

    // Signing out Maria clears only Maria's cookie; Admin stays signed in
    expect((await browserCall('auth/logout', { body: { userId: 'c_maria' }, userId: 'c_maria' })).status).toBe(200);
    expect((await browserCall('state', { userId: 'c_maria' })).status).toBe(401);
    expect((await browserCall('state', { userId: 'st_lynne' })).status).toBe(200);
    const stAfter = await browserCall('auth/status');
    expect(stAfter.json.accounts.map((a: any) => a.id)).toEqual(['st_lynne']);
  });

  it('persists admin isCoach flag on staff records', async () => {
    const admin = await as(ADMIN);
    const res = await admin.edit((d) => {
      const jacob = d.staff.find((s) => s.id === 'st_jacob')!;
      jacob.isCoach = true;
    });
    expect(res.status).toBe(200);
    expect((await admin.state()).staff.find((s) => s.id === 'st_jacob')?.isCoach).toBe(true);
    await admin.edit((d) => {
      const jacob = d.staff.find((s) => s.id === 'st_jacob')!;
      jacob.isCoach = false;
    });
    expect((await admin.state()).staff.find((s) => s.id === 'st_jacob')?.isCoach).toBe(false);
  });

  it('prevents coaches and admins from confirming appointments requested with another coach', async () => {
    const priya = await as(PRIYA);
    const lynne = await as(ADMIN);
    const jennifer = await as(COACH);

    // Priya's engagement (e_team) is coached by Jennifer (st_jennifer).
    // Tuesday 2026-11-10 10:00 is inside Jennifer's availability (day 2, 10:00-16:00).
    const book = await priya.edit((d) => act.bookSession(d, {
      engagementId: 'e_team', coachId: 'st_jennifer', type: 'Coaching Session', mode: 'Zoom',
      start: '2026-11-10T10:00', durationMin: 60, requestedBy: 'client',
    }));
    expect(book.status).toBe(200);
    const req = (await priya.state()).sessions.find((s) => s.start === '2026-11-10T10:00')!;
    expect(req.status).toBe('requested');

    // Lynne (admin + coach, but NOT the assigned coach) cannot confirm Jennifer's client's appointment
    const lynneConfirm = await lynne.edit((d) => act.setSessionStatus(d, req.id, 'scheduled'));
    expect(lynneConfirm.status).toBe(403);
    expect(lynneConfirm.json.error).toMatch(/assigned coach/i);

    // Also cannot bypass by reassigning coachId and confirming in one shot
    const lynneHijack = await lynne.edit((d) => {
      const s = d.sessions.find((x) => x.id === req.id)!;
      s.coachId = 'st_lynne';
      s.status = 'scheduled';
    });
    expect(lynneHijack.status).toBe(403);

    // Jennifer (the assigned coach) CAN confirm it
    const jenConfirm = await jennifer.edit((d) => act.setSessionStatus(d, req.id, 'scheduled'));
    expect(jenConfirm.status).toBe(200);
    expect((await priya.state()).sessions.find((s) => s.id === req.id)?.status).toBe('scheduled');
  });

  it('lets a solo client close their account without wiping coaching records', async () => {
    const admin = await as(ADMIN);
    const coach = await as(COACH);
    const maria = await as(MARIA);
    const mariaOtherDevice = await as(MARIA);

    // Queue an email to Maria so we can verify queued mail is purged
    await admin.edit((d) => {
      d.outbox.unshift({
        id: 'em_maria_test', kind: 'custom', toName: 'Maria Alvarez', toEmail: MARIA,
        subject: 'Hello', body: 'Test', createdAt: '2026-11-04T10:00:00Z', status: 'queued',
      });
    });

    // Staff/admin cannot use client account deletion
    expect((await admin.call('auth/delete-account', { body: { passcode: PASS } })).status).toBe(403);
    expect((await coach.call('auth/delete-account', { body: { passcode: PASS } })).status).toBe(403);

    // Missing CSRF header is rejected
    expect((await maria.call('auth/delete-account', { body: { passcode: PASS }, csrf: false })).status).toBe(403);

    // Wrong password is rejected and keeps the account intact
    expect((await maria.call('auth/delete-account', { body: { passcode: 'wrong-password-123' } })).status).toBe(401);
    expect((await maria.call('state')).status).toBe(200);

    // Correct password closes the account
    const del = await maria.call('auth/delete-account', { body: { passcode: PASS } });
    expect(del.status).toBe(200);
    expect(del.headers.get('Set-Cookie')).toContain('Max-Age=0');

    // Both devices are immediately signed out and cannot log back in
    expect((await maria.call('state')).status).toBe(401);
    expect((await mariaOtherDevice.call('state')).status).toBe(401);
    expect((await new Session().login(MARIA, PASS)).status).toBe(401);

    // Profile is anonymized; solo engagement/hours stay for staff; queued mail is cleared
    const full = await loadFullState(bucket, STATE_VERSION);
    const former = full!.clients.find((c) => c.id === 'c_maria')!;
    expect(former.name).toBe('Former client');
    expect(former.email).toContain('deleted+');
    expect(full!.engagements.some((e) => e.id === 'e_maria')).toBe(true);
    expect(full!.engagements.find((e) => e.id === 'e_maria')!.status).toBe('Completed');
    expect(full!.sessions.some((s) => s.engagementId === 'e_maria')).toBe(true);
    expect(full!.checkIns.some((ci) => ci.clientId === 'c_maria')).toBe(false);
    expect(full!.outbox.some((o) => o.id === 'em_maria_test')).toBe(false);
    expect(bucket.files.has('engagements/e_maria.json')).toBe(true);
  });

  it('detaches a team client from shared engagements when they delete their account', async () => {
    const priya = await as(PRIYA);
    const tom = await as(TOM);

    const del = await priya.call('auth/delete-account', { body: { passcode: PASS } });
    expect(del.status).toBe(200);

    const full = await loadFullState(bucket, STATE_VERSION);
    expect(full!.clients.find((c) => c.id === 'c_priya')!.name).toBe('Former client');
    const team = full!.engagements.find((e) => e.id === 'e_team')!;
    expect(team).toBeDefined();
    expect(team.clientIds).toEqual(['c_tom', 'c_aisha', 'c_luis']);
    expect(full!.checkIns.some((ci) => ci.clientId === 'c_priya')).toBe(false);
    expect(full!.actions.some((a) => a.clientId === 'c_priya')).toBe(false);
    expect(full!.preTasks.some((t) => t.clientId === 'c_priya')).toBe(false);

    // Other team members continue working normally
    const tomState = await tom.state();
    expect(tomState.engagements.map((e) => e.id)).toEqual(['e_team']);
  });

  it('refuses account deletion when the client is the last person on a team program', async () => {
    const priya = await as(PRIYA);
    const admin = await as(ADMIN);
    await admin.edit((d) => {
      const team = d.engagements.find((e) => e.id === 'e_team')!;
      team.clientIds = ['c_priya'];
    });
    const del = await priya.call('auth/delete-account', { body: { passcode: PASS } });
    expect(del.status).toBe(409);
    expect(String(del.json?.error ?? '')).toMatch(/last person on a team program/i);
    expect((await priya.call('state')).status).toBe(200);
  });

  it('refuses deletion when a concurrent roster edit leaves them last on a team program', async () => {
    const priya = await as(PRIYA);
    const admin = await as(ADMIN);
    await admin.edit((d) => {
      const team = d.engagements.find((e) => e.id === 'e_team')!;
      team.clientIds = ['c_priya', 'c_tom'];
    });
    // Between Priya's engagement read and write, the peer is removed — CAS must recheck and refuse.
    bucket.beforePut = (key) => {
      if (key !== 'engagements/e_team.json') return;
      const f = JSON.parse(bucket.files.get(key)!.text);
      f.engagement.clientIds = ['c_priya'];
      bucket.files.set(key, { text: JSON.stringify(f), etag: 'raced' });
    };
    const del = await priya.call('auth/delete-account', { body: { passcode: PASS } });
    expect(del.status).toBe(409);
    expect(String(del.json?.error ?? '')).toMatch(/last person on a team program/i);

    const full = await loadFullState(bucket, STATE_VERSION);
    expect(full!.engagements.find((e) => e.id === 'e_team')!.clientIds).toEqual(['c_priya']);
    expect(full!.clients.find((c) => c.id === 'c_priya')!.name).toBe('Priya Nair');
    expect(JSON.parse(bucket.files.get('users.json')!.text).c_priya).toBeDefined();
    expect((await priya.call('state')).status).toBe(200);
  });
});

describe('assessment report files', () => {
  const PDF = new TextEncoder().encode('%PDF-1.7\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');

  async function upload(s: Session, engagementId: string, taskId: string, body: Uint8Array = PDF, name = 'DiSC Report.pdf', csrf = true) {
    const headers: Record<string, string> = { Cookie: s.cookie, 'Content-Type': 'application/pdf' };
    if (csrf) headers['X-Requested-With'] = 'l2l';
    const qs = new URLSearchParams({ engagementId, taskId, name });
    const res = await handle(new Request(`${ORIGIN}/api/files/upload?${qs}`, { method: 'POST', headers, body }), env);
    return { status: res.status, json: await res.json() as any };
  }
  const taskOf = async (s: Session, engagementId: string, pred: (t: AppState['preTasks'][number]) => boolean) =>
    (await s.state()).preTasks.find((t) => t.engagementId === engagementId && pred(t))!;

  it('the coach attaches a PDF and only the right client can open it', async () => {
    const lynne = await as(ADMIN);
    const task = await taskOf(lynne, 'e_david', (t) => t.kind === 'assessment' && t.assignee === 'client');
    const up = await upload(lynne, 'e_david', task.id);
    expect(up.status).toBe(200);
    expect(up.json.file).toMatchObject({ name: 'DiSC Report.pdf', size: PDF.length, uploadedByName: expect.any(String) });
    const id = up.json.file.id as string;

    const david = await as(DAVID);
    expect((await taskOf(david, 'e_david', (t) => t.id === task.id)).files?.map((f) => f.id)).toEqual([id]);
    const dl = await david.call(`files/e_david/${id}`);
    expect(dl.status).toBe(200);
    expect(dl.headers.get('Content-Type')).toBe('application/pdf');
    expect(dl.headers.get('Content-Security-Policy')).toContain('sandbox');

    // Another client, and a coach who isn't on the program, get a plain 404
    expect((await (await as(MARIA)).call(`files/e_david/${id}`)).status).toBe(404);
    expect((await (await as(COACH)).call(`files/e_david/${id}`)).status).toBe(404);
  });

  it('accepts PDFs only, up to 10 MB, from staff on the program, with the CSRF header', async () => {
    const lynne = await as(ADMIN);
    const task = await taskOf(lynne, 'e_david', (t) => t.kind === 'assessment' && t.assignee === 'client');
    expect((await upload(lynne, 'e_david', task.id, new TextEncoder().encode('<html>hi</html>'))).status).toBe(415);
    const big = new Uint8Array(10 * 1024 * 1024 + 1); big.set(PDF);
    expect((await upload(lynne, 'e_david', task.id, big)).status).toBe(413);
    expect((await upload(lynne, 'e_david', task.id, PDF, 'x.pdf', false)).status).toBe(403);
    expect((await upload(await as(DAVID), 'e_david', task.id)).status).toBe(403);
    expect((await upload(await as(COACH), 'e_david', task.id)).status).toBe(403);
    const notAssessment = await taskOf(lynne, 'e_david', (t) => t.kind === 'contract');
    expect((await upload(lynne, 'e_david', notAssessment.id)).status).toBe(400);
    // Nothing was stored by any refused upload
    expect([...bucket.files.keys()].filter((k) => k.startsWith('files/'))).toEqual([]);
  });

  it('cleans up file names', async () => {
    const lynne = await as(ADMIN);
    const task = await taskOf(lynne, 'e_david', (t) => t.kind === 'assessment' && t.assignee === 'client');
    const up = await upload(lynne, 'e_david', task.id, PDF, '../../etc/"evil"\u0007name');
    expect(up.json.file.name).toBe('evilname.pdf');
  });

  it('a team member\'s personal report is hidden from teammates', async () => {
    const jen = await as(COACH);
    const priyaId = (await jen.state()).clients.find((c) => c.email === PRIYA)!.id;
    const task = await taskOf(jen, 'e_team', (t) => t.kind === 'assessment' && t.clientId === priyaId);
    const id = (await upload(jen, 'e_team', task.id)).json.file.id;
    expect((await (await as(PRIYA)).call(`files/e_team/${id}`)).status).toBe(200);
    const tom = await as(TOM);
    expect((await tom.call(`files/e_team/${id}`)).status).toBe(404);
    expect((await tom.state()).preTasks.some((t) => t.id === task.id)).toBe(false);
  });

  it('file lists can\'t be forged through ordinary edits, and steps with reports can\'t be deleted', async () => {
    const lynne = await as(ADMIN);
    const task = await taskOf(lynne, 'e_david', (t) => t.kind === 'assessment' && t.assignee === 'client');
    const fake = { id: 'f_fake', name: 'x.pdf', size: 1, uploadedAt: 'x', uploadedByName: 'x' };
    // A staff edit that smuggles in files is accepted for the other fields but the files are ignored
    expect((await lynne.edit((d) => { const t = d.preTasks.find((x) => x.id === task.id)!; t.title = 'Renamed'; t.files = [fake]; })).status).toBe(200);
    expect((await taskOf(lynne, 'e_david', (t) => t.id === task.id)).files).toBeUndefined();
    // A client can't add one at all
    expect((await (await as(DAVID)).edit((d) => { d.preTasks.find((x) => x.id === task.id)!.files = [fake]; })).status).toBe(403);

    const id = (await upload(lynne, 'e_david', task.id)).json.file.id;
    expect((await lynne.call('mutate', { body: { changes: [{ c: 'preTasks', op: 'delete', id: task.id, engagementId: 'e_david' }] } })).status).toBe(403);
    // Ticking the step off as the client keeps the report attached
    const david = await as(DAVID);
    expect((await david.edit((d) => act.setTaskDone(d, task.id, true))).status).toBe(200);
    expect((await taskOf(lynne, 'e_david', (t) => t.id === task.id)).files?.length).toBe(1);

    // Removing it deletes the PDF too; then the step can be deleted
    expect((await david.call('files/delete', { body: { engagementId: 'e_david', fileId: id } })).status).toBe(403);
    expect((await lynne.call('files/delete', { body: { engagementId: 'e_david', fileId: id } })).status).toBe(200);
    expect(bucket.files.has(`files/e_david/${id}.pdf`)).toBe(false);
    expect((await taskOf(lynne, 'e_david', (t) => t.id === task.id)).files).toBeUndefined();
    expect((await lynne.call('mutate', { body: { changes: [{ c: 'preTasks', op: 'delete', id: task.id, engagementId: 'e_david' }] } })).status).toBe(200);
  });
  const storedReports = () => [...bucket.files.keys()].filter((k) => k.startsWith('files/'));
  async function addTeamWideAssessment(admin: Session) {
    expect((await admin.edit((d) => {
      d.preTasks.push({ id: 't_team_5b', engagementId: 'e_team', title: 'Five Behaviors team report', description: '', kind: 'assessment', assignee: 'client', done: false });
    })).status).toBe(200);
    return 't_team_5b';
  }

  it('deletes a solo client\'s reports when they delete their account', async () => {
    const lynne = await as(ADMIN);
    const task = await taskOf(lynne, 'e_david', (t) => t.kind === 'assessment' && t.assignee === 'client');
    const id = (await upload(lynne, 'e_david', task.id)).json.file.id;
    expect(storedReports()).toEqual([`files/e_david/${id}.pdf`]);

    expect((await (await as(DAVID)).call('auth/delete-account', { body: { passcode: PASS } })).status).toBe(200);
    expect(storedReports()).toEqual([]);
    expect((await taskOf(lynne, 'e_david', (t) => t.id === task.id)).files).toBeUndefined();
    expect((await lynne.call(`files/e_david/${id}`)).status).toBe(404);
  });

  it('deletes only a team member\'s own reports when they delete their account', async () => {
    const lynne = await as(ADMIN);
    const priyaId = (await lynne.state()).clients.find((c) => c.email === PRIYA)!.id;
    const personal = await taskOf(lynne, 'e_team', (t) => t.kind === 'assessment' && t.clientId === priyaId);
    const mine = (await upload(lynne, 'e_team', personal.id)).json.file.id;
    const shared = (await upload(lynne, 'e_team', await addTeamWideAssessment(lynne))).json.file.id;

    expect((await (await as(PRIYA)).call('auth/delete-account', { body: { passcode: PASS } })).status).toBe(200);
    expect(storedReports()).toEqual([`files/e_team/${shared}.pdf`]);
    expect((await (await as(TOM)).call(`files/e_team/${shared}`)).status).toBe(200);
    expect((await lynne.call(`files/e_team/${mine}`)).status).toBe(404);
  });

  it('deletes a person\'s reports when an admin takes them off a program, so a replacement never sees them', async () => {
    const lynne = await as(ADMIN);
    // Team: Priya is removed; her personal report goes, the team-wide one stays
    const priyaId = (await lynne.state()).clients.find((c) => c.email === PRIYA)!.id;
    const personal = await taskOf(lynne, 'e_team', (t) => t.kind === 'assessment' && t.clientId === priyaId);
    await upload(lynne, 'e_team', personal.id);
    const shared = (await upload(lynne, 'e_team', await addTeamWideAssessment(lynne))).json.file.id;
    expect((await lynne.edit((d) => {
      const e = d.engagements.find((x) => x.id === 'e_team')!;
      e.clientIds = e.clientIds.filter((id) => id !== priyaId);
    })).status).toBe(200);
    expect(storedReports()).toEqual([`files/e_team/${shared}.pdf`]);

    // Executive Coaching: swapping the client removes the old client's reports before the new one can see them
    const task = await taskOf(lynne, 'e_david', (t) => t.kind === 'assessment' && t.assignee === 'client');
    const davids = (await upload(lynne, 'e_david', task.id)).json.file.id;
    expect((await lynne.edit((d) => { d.engagements.find((x) => x.id === 'e_david')!.clientIds = ['c_maria']; })).status).toBe(200);
    expect(storedReports()).toEqual([`files/e_team/${shared}.pdf`]);
    expect((await (await as(MARIA)).call(`files/e_david/${davids}`)).status).toBe(404);
  });

  it('lets an admin delete a program (removing its reports and freeing its client), while blocking coaches', async () => {
    const lynne = await as(ADMIN);
    const jen = await as(COACH);
    const task = await taskOf(lynne, 'e_david', (t) => t.kind === 'assessment' && t.assignee === 'client');
    await upload(lynne, 'e_david', task.id);
    expect(storedReports().length).toBe(1);

    // Coach cannot delete a program
    expect((await jen.call('mutate', { body: { changes: [{ c: 'engagements', op: 'delete', id: 'e_team' }] } })).status).toBe(403);

    // Admin deletes e_david; its PDF reports are deleted too and David can now be removed
    const del = await lynne.edit((d) => {
      d.engagements = d.engagements.filter((x) => x.id !== 'e_david');
      d.preTasks = d.preTasks.filter((x) => x.engagementId !== 'e_david');
      d.contracts = d.contracts.filter((x) => x.engagementId !== 'e_david');
      d.sessions = d.sessions.filter((x) => x.engagementId !== 'e_david');
      d.checkIns = d.checkIns.filter((x) => x.engagementId !== 'e_david');
      d.actions = d.actions.filter((x) => x.engagementId !== 'e_david');
      d.messages = d.messages.filter((x) => x.engagementId !== 'e_david');
    });
    expect(del.status).toBe(200);
    expect(storedReports()).toEqual([]);
    expect((await lynne.state()).engagements.some((e) => e.id === 'e_david')).toBe(false);
    expect((await lynne.edit((d) => { d.clients = d.clients.filter((c) => c.id !== 'c_david'); })).status).toBe(200);
  });

  it('hides other coaches\' and admins\' messages from staff accounts and blocks posting in another coach\'s thread', async () => {
    const lynne = await as(ADMIN);
    const jen = await as(COACH);

    // Jennifer (coach of e_team) sends a message to her team
    expect((await jen.edit((d) => act.sendMessage(d, { engagementId: 'e_team', fromRole: 'coach', fromId: 'st_jennifer', fromName: 'Jennifer Jacobson', text: 'Coach-only note to team' }))).status).toBe(200);

    // Admin (Lynne) does not see e_team messages in her state and cannot post into e_team
    const lynneState = await lynne.state();
    expect(lynneState.messages.some((m) => m.engagementId === 'e_team')).toBe(false);
    expect((await lynne.call('mutate', {
      body: { changes: [{ c: 'messages', op: 'upsert', record: { id: 'm_admin_intrude', engagementId: 'e_team', fromRole: 'admin', fromId: 'st_lynne', fromName: 'Lynne Powers', text: 'hi', at: '2026-11-05T10:00', readBy: ['st_lynne'] } }] },
    })).status).toBe(403);

    // If e_team is reassigned to Lynne, she still does not see Jennifer's prior messages to the client
    expect((await lynne.edit((d) => { d.engagements.find((e) => e.id === 'e_team')!.coachId = 'st_lynne'; })).status).toBe(200);
    const afterReassign = await lynne.state();
    expect(afterReassign.messages.some((m) => m.engagementId === 'e_team' && m.fromId === 'st_jennifer')).toBe(false);
  });
});
