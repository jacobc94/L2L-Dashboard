import React from 'react';
import { AlertTriangle, ArrowRight, Info, KeyRound, Lock, Mail, X } from 'lucide-react';
import { Avatar, Btn, Field, Input, Logo, PasswordInput } from './ui';
import { ThemeToggle } from '../theme';
import { useStore } from '../store';
import { api, ApiError } from '../api';

type View = 'signin' | 'join' | 'setup' | 'request-reset' | 'reset' | 'magic-request' | 'magic';

function parseAccessHash() {
  const q = window.location.hash.split('?')[1] ?? '';
  const p = new URLSearchParams(q);
  if (window.location.hash.startsWith('#/join')) return { kind: 'join' as const, email: p.get('email') ?? '', code: p.get('code') ?? '' };
  if (window.location.hash.startsWith('#/reset')) return { kind: 'reset' as const, email: p.get('email') ?? '', code: p.get('token') ?? '' };
  if (window.location.hash.startsWith('#/magic')) return { kind: 'magic' as const, email: p.get('email') ?? '', code: p.get('token') ?? '' };
  return null;
}

export function Login() {
  const { mode, signIn, signInAs, bootstrap, join, resetPasscode, magicSignIn, continueAs, signOutAccount, cloudAccounts, state, needsBootstrap } = useStore();
  const preset = React.useMemo(parseAccessHash, []);
  const [view, setView] = React.useState<View>(preset?.kind ?? (needsBootstrap ? 'setup' : 'signin'));
  const [email, setEmail] = React.useState(preset?.email ?? '');
  const [code, setCode] = React.useState('');
  const [invite, setInvite] = React.useState(preset?.kind === 'join' ? preset.code : '');
  const [resetToken] = React.useState(preset?.kind === 'reset' ? preset.code : '');
  const [magicToken] = React.useState(preset?.kind === 'magic' ? preset.code : '');
  const [pass2, setPass2] = React.useState('');
  const [name, setName] = React.useState('');
  const [key, setKey] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [requested, setRequested] = React.useState(false);
  const cloud = mode === 'cloud';

  React.useEffect(() => { if (needsBootstrap && view === 'signin') setView('setup'); }, [needsBootstrap, view]);
  // Demo mode has no email: a sign-in link can't work there, so fall back to the demo sign-in screen
  React.useEffect(() => { if (mode === 'demo' && (view === 'magic' || view === 'magic-request')) setView('signin'); }, [mode, view]);
  const finish = (err: string | null) => {
    setBusy(false);
    setError(err);
    if (!err) window.location.hash = '';
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (view !== 'signin' && view !== 'request-reset' && view !== 'magic-request' && code !== pass2) { setError('The two passwords don\'t match.'); return; }
    setBusy(true);
    if (view === 'signin') finish(await signIn(email, code));
    else if (view === 'join') finish(await join({ email, code: invite, passcode: code }));
    else if (view === 'reset') finish(await resetPasscode({ email, token: resetToken, passcode: code }));
    else if (view === 'request-reset' || view === 'magic-request') {
      try { await api(view === 'request-reset' ? 'auth/request-reset' : 'auth/request-magic-link', { body: { email } }); setRequested(true); }
      catch (err) { setError(err instanceof ApiError ? err.message : 'Could not reach the server.'); }
      setBusy(false);
    }
    else finish(await bootstrap({ key, name, email, passcode: code }));
  };

  const group = (title: string, items: Array<{ id: string; name: string; sub: string; role: 'admin' | 'coach' | 'client' }>) => (
    <div>
      <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-brand-400 dark:text-brand-300">{title}</p>
      <div className="flex flex-wrap gap-1.5">
        {items.map((i) => (
          <button key={i.id} onClick={() => { signInAs(i.role, i.id); window.location.hash = i.role === 'client' ? '/home' : '/dashboard'; }} className="rounded-lg bg-white px-2.5 py-1.5 text-left text-xs ring-1 ring-inset ring-brand-200 transition hover:bg-brand-50 hover:ring-brand-400 dark:bg-brand-900 dark:ring-brand-700 dark:hover:bg-brand-800 dark:hover:ring-brand-500">
            <span className="block font-bold text-brand-800 dark:text-brand-50">{i.name}</span>
            <span className="block text-[10px] text-brand-400 dark:text-brand-300">{i.sub}</span>
          </button>
        ))}
      </div>
    </div>
  );

  const heading = view === 'signin' ? 'Sign in' : view === 'join' ? 'Join the portal' : view === 'setup' ? 'First-time setup' : view === 'reset' ? 'Choose a new password' : view === 'magic' ? 'Almost there' : view === 'magic-request' ? 'Sign in by email' : 'Reset your password';
  const sub = view === 'signin' ? 'Sign in with the email we sent you.'
    : view === 'join' ? 'Enter the invite code you were sent and choose your own password.'
    : view === 'request-reset' ? 'Enter your email and we’ll send a reset link if an account exists.'
    : view === 'magic-request' ? 'No password needed. Enter your email and we’ll send you a sign-in link.'
    : view === 'magic' ? 'Tap the button below to finish signing in.'
    : view === 'reset' ? 'Choose a new password for your account.'
    : 'Create the first admin account. You\'ll need the setup key stored as a secret on the server.';

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr,1fr]">
      <div className="relative hidden flex-col justify-between overflow-hidden bg-brand-800 p-12 text-white lg:flex">
        <div className="absolute -right-24 -top-24 h-96 w-96 rounded-full bg-brand-700/60" />
        <div className="absolute -bottom-32 -left-16 h-80 w-80 rounded-full bg-crimson-600/25" />
        <div className="relative inline-block self-start rounded-xl bg-white px-4 py-2"><Logo className="h-10" /></div>
        <div className="relative">
          <p className="font-display text-sm font-bold uppercase tracking-[0.2em] text-crimson-300">Coaching Portal</p>
          <h1 className="mt-3 font-display text-5xl font-extrabold leading-[1.05]">Engage, Align,<br />and Thrive.</h1>
          <p className="mt-5 max-w-md text-brand-100">Your program, sessions, hours, agreement and weekly progress — together in one place, with your coach one message away.</p>
          <ol className="mt-8 grid max-w-md grid-cols-2 gap-3 text-sm">
            {['Identify', 'Assess & Plan', 'Connect', 'Evolve'].map((p, i) => (
              <li key={p} className="flex items-center gap-3 rounded-xl bg-white/10 px-3.5 py-2.5"><span className="flex h-6 w-6 items-center justify-center rounded-full bg-crimson-600 text-xs font-extrabold">{i + 1}</span>{p}</li>
            ))}
          </ol>
        </div>
        <p className="relative text-xs text-brand-200">{state.settings.orgName} · {state.settings.phone}</p>
      </div>

      <div className="relative flex items-center justify-center bg-sand-50 p-6 dark:bg-brand-950 sm:p-12">
        <div className="absolute right-4 top-4 sm:right-6 sm:top-6"><ThemeToggle /></div>
        <div className="w-full max-w-md">
          <div className="mb-8 inline-block rounded-lg bg-white px-3 py-1.5 lg:hidden"><Logo className="h-10" /></div>
          <h2 className="font-display text-2xl font-extrabold dark:text-brand-50">{cloud ? heading : 'Sign in'}</h2>
          <p className="mt-1 text-sm text-brand-500 dark:text-brand-300">{cloud ? sub : 'Sign in with the email we sent you.'}</p>

          {cloud && view === 'signin' && cloudAccounts.length > 0 && (
            <div className="mt-5 rounded-2xl border border-brand-200 bg-white p-3.5 shadow-sm dark:border-brand-700 dark:bg-brand-900">
              <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-brand-400 dark:text-brand-300">Already signed in on this browser</p>
              <div className="space-y-1.5">
                {cloudAccounts.map((a) => (
                  <div key={a.id} className="flex items-center gap-2 rounded-xl bg-brand-50/70 p-1.5 dark:bg-brand-800/70">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setError(null);
                        setBusy(true);
                        const err = await continueAs(a.id);
                        setBusy(false);
                        setError(err);
                      }}
                      className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-2 py-1 text-left transition hover:bg-white dark:hover:bg-brand-800"
                    >
                      <Avatar name={a.name} size={32} tone={a.role === 'admin' ? 'crimson' : 'teal'} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-bold text-brand-800 dark:text-brand-50">{a.name}</span>
                        <span className="block truncate text-xs text-brand-500 dark:text-brand-300">{a.role === 'admin' ? 'Admin' : a.role === 'coach' ? 'Coach' : 'Client'} · {a.email}</span>
                      </span>
                      <ArrowRight className="h-4 w-4 shrink-0 text-brand-400 dark:text-brand-300" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Sign out ${a.name}`}
                      title={`Sign out ${a.name}`}
                      disabled={busy}
                      onClick={() => signOutAccount(a.id)}
                      className="rounded-lg p-1.5 text-brand-400 hover:bg-white hover:text-crimson-600 dark:text-brand-300 dark:hover:bg-brand-900 dark:hover:text-crimson-400"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
              <p className="mt-2.5 text-[11px] text-brand-400 dark:text-brand-300">Or sign in below to use a different account in this tab.</p>
            </div>
          )}
          {requested && (view === 'request-reset' || view === 'magic-request') ? (
            <p role="status" className="mt-6 rounded-lg bg-brand-50 p-4 text-sm text-brand-700 dark:bg-brand-900 dark:text-brand-200">{view === 'magic-request'
              ? 'Check your inbox. If an account exists for that email, we’ll send a sign-in link. It works once and expires in 20 minutes. If it doesn’t arrive, check your spam folder or contact an administrator.'
              : 'If an account exists for that email, we’ll attempt to send a reset link. If it doesn’t arrive, contact an administrator.'}</p>
          ) : view === 'magic' ? (
            <div className="mt-6 space-y-4">
              <p className="text-sm text-brand-600 dark:text-brand-200">You’re signing in as <span className="font-bold">{email}</span>. This link can only be used once.</p>
              {error && <p role="alert" className="rounded-lg bg-crimson-50 p-3 text-sm font-semibold text-crimson-700 dark:bg-crimson-900/40 dark:text-crimson-300">{error}</p>}
              <Btn variant="accent" className="w-full" disabled={busy} icon={<Mail className="h-4 w-4" />} onClick={async () => { setError(null); setBusy(true); finish(await magicSignIn({ email, token: magicToken })); }}>
                {busy ? 'One moment…' : 'Sign me in'}
              </Btn>
              {error && <Btn variant="secondary" className="w-full" disabled={busy} onClick={() => { window.location.hash = ''; setView('magic-request'); setError(null); setRequested(false); }}>Email me a new link</Btn>}
            </div>
          ) : <form onSubmit={submit} className="mt-6 space-y-4">
            {view === 'setup' && (
              <>
                <Field label="Setup key"><PasswordInput value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" required /></Field>
                <Field label="Your name"><Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required /></Field>
              </>
            )}
            <Field label="Email"><Input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>
            {view === 'join' && <Field label="Invite code"><Input value={invite} onChange={(e) => setInvite(e.target.value)} autoComplete="one-time-code" className="font-mono tracking-wider" required /></Field>}
            {view !== 'request-reset' && view !== 'magic-request' && <Field label={view === 'signin' ? 'Password' : 'Choose a password'} hint={view !== 'signin' ? 'At least 10 characters. A few random words works well.' : undefined}>
              <PasswordInput autoComplete={view === 'signin' ? 'current-password' : 'new-password'} value={code} onChange={(e) => setCode(e.target.value)} required />
            </Field>}
            {view !== 'signin' && view !== 'request-reset' && view !== 'magic-request' && <Field label="Confirm password"><PasswordInput autoComplete="new-password" value={pass2} onChange={(e) => setPass2(e.target.value)} required /></Field>}
            {error && <p role="alert" className="rounded-lg bg-crimson-50 p-3 text-sm font-semibold text-crimson-700 dark:bg-crimson-900/40 dark:text-crimson-300">{error}</p>}
            <Btn type="submit" variant="accent" className="w-full" disabled={busy} icon={view === 'signin' ? <Lock className="h-4 w-4" /> : <KeyRound className="h-4 w-4" />}>
              {busy ? 'One moment…' : view === 'signin' ? 'Sign in' : view === 'join' ? 'Create my account' : view === 'setup' ? 'Create admin account' : view === 'reset' ? 'Reset password' : view === 'magic-request' ? 'Email me a sign-in link' : 'Send reset link'}
            </Btn>
          </form>}

          {cloud && view === 'signin' && !needsBootstrap && (
            <Btn variant="secondary" className="mt-3 w-full" disabled={busy} icon={<Mail className="h-4 w-4" />} onClick={() => { setView('magic-request'); setError(null); setRequested(false); }}>
              Email me a sign-in link instead
            </Btn>
          )}

          {cloud && (
            <div className="mt-5 flex flex-wrap gap-x-5 gap-y-1 text-sm">
              {view !== 'signin' && !needsBootstrap && <button className="font-bold text-crimson-700 hover:underline dark:text-crimson-400" onClick={() => { window.location.hash = ''; setView('signin'); setError(null); setRequested(false); }}>Back to sign in</button>}
              {view === 'signin' && <button className="font-bold text-crimson-700 hover:underline dark:text-crimson-400" onClick={() => { setView('join'); setError(null); }}>Join with an invite code</button>}
              {view === 'signin' && <button className="font-bold text-crimson-700 hover:underline dark:text-crimson-400" onClick={() => { setView('request-reset'); setError(null); }}>Forgot your password?</button>}
            </div>
          )}

          {!cloud && (
            <div className="mt-8 rounded-2xl border border-dashed border-brand-200 bg-white/70 p-4 dark:border-brand-700 dark:bg-brand-900/70">
              <p className="mb-3 flex items-center gap-1.5 text-xs font-bold text-brand-600 dark:text-brand-200"><Info className="h-4 w-4 text-crimson-600 dark:text-crimson-400" />Demo mode — jump in as anyone</p>
              <div className="space-y-3">
                {group('L2L admin', state.staff.filter((s) => s.role === 'admin').map((s) => ({ id: s.id, name: s.name, sub: 'Admin', role: 'admin' as const })))}
                {group('L2L coach', state.staff.filter((s) => s.role === 'coach').map((s) => ({ id: s.id, name: s.name, sub: 'Coach', role: 'coach' as const })))}
                {group('Client', state.clients.map((c) => ({ id: c.id, name: c.name, sub: state.orgs.find((o) => o.id === c.orgId)?.name ?? '', role: 'client' as const })))}
              </div>
              <p className="mt-3 flex items-center gap-1 text-[11px] text-brand-400 dark:text-brand-300">All fictional data. <ArrowRight className="h-3 w-3" /> Deploy with the API for real sign-in.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function ServerUnreachable() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-sand-50 p-6 dark:bg-brand-950">
      <div className="w-full max-w-lg rounded-2xl border border-amber-200 bg-white p-6 shadow-sm dark:border-amber-800 dark:bg-brand-900">
        <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300"><AlertTriangle className="h-5 w-5" /><h1 className="font-display text-lg font-extrabold">The portal server is unavailable</h1></div>
        <p className="mt-4 text-sm text-brand-700 dark:text-brand-200">We couldn&apos;t reach the live sign-in service. Refresh this page in a moment. If it keeps happening, contact your L2L administrator.</p>
      </div>
    </div>
  );
}

export function SetupProblems({ problems }: { problems: string[] }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-sand-50 p-6 dark:bg-brand-950">
      <div className="w-full max-w-lg rounded-2xl border border-amber-200 bg-white p-6 shadow-sm dark:border-amber-800 dark:bg-brand-900">
        <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300"><AlertTriangle className="h-5 w-5" /><h1 className="font-display text-lg font-extrabold">The server isn't fully set up yet</h1></div>
        <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-brand-700 dark:text-brand-200">{problems.map((p) => <li key={p}>{p}</li>)}</ul>
        <p className="mt-4 text-sm text-brand-500 dark:text-brand-300">Follow the “Deploying with Cloudflare R2” steps in the README, then reload this page.</p>
      </div>
    </div>
  );
}

export function Loading() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-sand-50 dark:bg-brand-950" role="status" aria-label="Loading">
      <div className="flex items-center gap-3 text-brand-500 dark:text-brand-300"><span className="h-5 w-5 animate-spin rounded-full border-2 border-brand-200 border-t-crimson-600 dark:border-brand-700 dark:border-t-crimson-500" />Loading…</div>
    </div>
  );
}
