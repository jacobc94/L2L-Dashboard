import React from 'react';
import { Check, KeyRound, Palette, Trash2, UserRound } from 'lucide-react';
import { Avatar, Badge, Btn, Card, CardHeader, Field, Input, Modal, PageHeader, PasswordInput, Textarea } from '../components/ui';
import { ThemeToggle, useTheme } from '../theme';
import { ApiError, api } from '../api';
import { useStore } from '../store';
import { Client, Staff } from '../types';

const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
const isStaffRecord = (p: Staff | Client): p is Staff => 'role' in p;

/** Everyone's own profile: what they may edit about themselves, plus (live mode) their passcode. */
export function ProfilePage() {
  const { me, mode, state, isAdmin } = useStore();
  if (!me) return null;
  const org = !isStaffRecord(me) ? state.orgs.find((o) => o.id === me.orgId) : undefined;
  return (
    <div data-tour="profile-page">
      <PageHeader title="My profile" subtitle="Keep your details current — your coach and the L2L team see these." />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_360px]">
        <div className="space-y-5">
          {isStaffRecord(me) ? <StaffProfileCard staff={me} canEditEmail={isAdmin} /> : (
            <>
              <ClientProfileCard client={me} orgName={org?.name} />
              <DeleteAccountCard />
            </>
          )}
        </div>
        <div className="space-y-5">
          <Card className="p-5">
            <div className="flex items-center gap-3">
              <Avatar name={me.name} size={48} tone={isStaffRecord(me) && me.role === 'admin' ? 'crimson' : 'teal'} />
              <div className="min-w-0">
                <p className="truncate font-display font-bold dark:text-brand-50">{me.name}</p>
                <p className="truncate text-xs text-brand-500 dark:text-brand-300">{me.title || (isStaffRecord(me) ? 'L2L team' : org?.name)}</p>
                <div className="mt-1.5"><Badge tone={isStaffRecord(me) && me.role === 'admin' ? 'crimson' : 'teal'}>{isStaffRecord(me) ? (me.role === 'admin' ? 'Admin' : 'Coach') : 'Client'}</Badge></div>
              </div>
            </div>
          </Card>
          <AppearanceCard />
          {mode === 'cloud' && <PasscodeCard />}
        </div>
      </div>
    </div>
  );
}

function AppearanceCard() {
  const { theme, resolvedTheme } = useTheme();
  const note = theme === 'system' ? `Following your device (${resolvedTheme}).` : `Always using ${theme} mode.`;
  return (
    <Card>
      <CardHeader title="Appearance" subtitle="Saved on this device" icon={<Palette className="h-5 w-5" />} />
      <div className="space-y-2.5 p-5">
        <ThemeToggle showLabels />
        <p className="text-xs text-brand-500 dark:text-brand-300">{note}</p>
      </div>
    </Card>
  );
}

function SavedNote({ show }: { show: boolean }) {
  return show ? <span role="status" className="inline-flex items-center gap-1 text-sm font-semibold text-emerald-700 dark:text-emerald-400"><Check className="h-4 w-4" /> Saved</span> : null;
}

function useSavedFlash() {
  const [saved, setSaved] = React.useState(false);
  React.useEffect(() => {
    if (!saved) return;
    const t = setTimeout(() => setSaved(false), 2500);
    return () => clearTimeout(t);
  }, [saved]);
  return [saved, () => setSaved(true)] as const;
}

function StaffProfileCard({ staff, canEditEmail }: { staff: Staff; canEditEmail: boolean }) {
  const { state, mutate } = useStore();
  const [f, setF] = React.useState({ name: staff.name, title: staff.title, credentials: staff.credentials ?? '', bio: staff.bio ?? '', timezone: staff.timezone, email: staff.email });
  const [saved, flash] = useSavedFlash();
  const taken = canEditEmail && [...state.clients, ...state.staff].some((p) => p.email.toLowerCase() === f.email.trim().toLowerCase() && p.id !== staff.id);
  const valid = f.name.trim() && (!canEditEmail || (EMAIL_RE.test(f.email.trim()) && !taken));
  const dirty = f.name !== staff.name || f.title !== staff.title || f.credentials !== (staff.credentials ?? '') || f.bio !== (staff.bio ?? '') || f.timezone !== staff.timezone || (canEditEmail && f.email !== staff.email);
  return (
    <Card>
      <CardHeader title="Your details" icon={<UserRound className="h-5 w-5" />} />
      <form className="grid gap-4 p-5 sm:grid-cols-2" onSubmit={(e) => {
        e.preventDefault();
        if (!valid) return;
        mutate((d) => {
          const t = d.staff.find((s) => s.id === staff.id);
          if (!t) return;
          Object.assign(t, {
            name: f.name.trim(), title: f.title.trim(), credentials: f.credentials.trim() || undefined, bio: f.bio.trim() || undefined,
            timezone: f.timezone.trim() || 'Pacific Time', ...(canEditEmail ? { email: f.email.trim() } : {}),
          });
        });
        flash();
      }}>
        <Field label="Full name"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></Field>
        <Field label="Credentials"><Input value={f.credentials} onChange={(e) => setF({ ...f, credentials: e.target.value })} placeholder="e.g. BCC, ICF" /></Field>
        <Field label="Title" className="sm:col-span-2"><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <Field label="Email (your sign-in)" hint={taken ? 'That email is already used by someone else.' : canEditEmail ? undefined : 'Ask an admin if this needs to change.'}>
          <Input type="email" value={f.email} disabled={!canEditEmail} onChange={(e) => setF({ ...f, email: e.target.value })} />
        </Field>
        <Field label="Time zone shown to clients"><Input value={f.timezone} onChange={(e) => setF({ ...f, timezone: e.target.value })} placeholder="e.g. Pacific Time" /></Field>
        <Field label="Bio" className="sm:col-span-2" hint="Shown on your team card."><Textarea rows={3} value={f.bio} maxLength={1000} onChange={(e) => setF({ ...f, bio: e.target.value })} /></Field>
        <div className="flex items-center gap-3 sm:col-span-2"><Btn type="submit" variant="accent" disabled={!valid || !dirty}>Save changes</Btn><SavedNote show={saved} /></div>
      </form>
    </Card>
  );
}

function ClientProfileCard({ client, orgName }: { client: Client; orgName?: string }) {
  const { mutate } = useStore();
  const [f, setF] = React.useState({ name: client.name, title: client.title, phone: client.phone ?? '' });
  const [saved, flash] = useSavedFlash();
  const dirty = f.name !== client.name || f.title !== client.title || f.phone !== (client.phone ?? '');
  return (
    <Card>
      <CardHeader title="Your details" icon={<UserRound className="h-5 w-5" />} />
      <form className="grid gap-4 p-5 sm:grid-cols-2" onSubmit={(e) => {
        e.preventDefault();
        if (!f.name.trim()) return;
        mutate((d) => {
          const t = d.clients.find((c) => c.id === client.id);
          if (t) Object.assign(t, { name: f.name.trim(), title: f.title.trim(), phone: f.phone.trim() || undefined });
        });
        flash();
      }}>
        <Field label="Full name"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></Field>
        <Field label="Title"><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <Field label="Phone"><Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
        <Field label="Organization"><Input value={orgName ?? ''} disabled /></Field>
        <Field label="Email (your sign-in)" className="sm:col-span-2" hint="Ask your coach or an L2L admin if this needs to change."><Input type="email" value={client.email} disabled /></Field>
        <div className="flex items-center gap-3 sm:col-span-2"><Btn type="submit" variant="accent" disabled={!f.name.trim() || !dirty}>Save changes</Btn><SavedNote show={saved} /></div>
      </form>
    </Card>
  );
}

/** Live mode: change your own passcode. Signs out your other devices. */
export function PasscodeCard() {
  const [cur, setCur] = React.useState('');
  const [next, setNext] = React.useState('');
  const [msg, setMsg] = React.useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = React.useState(false);
  return (
    <Card>
      <CardHeader title="Change my password" icon={<KeyRound className="h-5 w-5" />} />
      <form className="space-y-4 p-5" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setMsg(null);
        try { await api('auth/change-passcode', { body: { current: cur, next } }); setMsg({ ok: true, text: 'Password changed. Other devices have been signed out.' }); setCur(''); setNext(''); }
        catch (err) { setMsg({ ok: false, text: err instanceof ApiError ? err.message : 'Could not reach the server.' }); }
        setBusy(false);
      }}>
        <Field label="Current password"><PasswordInput autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} required /></Field>
        <Field label="New password" hint="At least 10 characters."><PasswordInput autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} required /></Field>
        <div className="flex flex-wrap items-center gap-3"><Btn type="submit" variant="accent" disabled={busy || next.length < 10}>Change password</Btn>{msg && <span role="status" className={`text-sm font-semibold ${msg.ok ? 'text-emerald-700' : 'text-crimson-700'}`}>{msg.text}</span>}</div>
      </form>
    </Card>
  );
}

/** Clients only: permanently delete their own account. */
export function DeleteAccountCard() {
  const { mode, deleteAccount } = useStore();
  const [open, setOpen] = React.useState(false);
  const [passcode, setPasscode] = React.useState('');
  const [confirmText, setConfirmText] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const close = () => {
    if (busy) return;
    setOpen(false);
    setPasscode('');
    setConfirmText('');
    setError(null);
  };

  const canSubmit = mode === 'cloud' ? passcode.length > 0 : confirmText.trim().toUpperCase() === 'DELETE';

  const onConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit || busy) return;
    setBusy(true);
    setError(null);
    const err = await deleteAccount(mode === 'cloud' ? passcode : undefined);
    if (err) {
      setError(err);
      setBusy(false);
    }
  };

  return (
    <>
      <Card>
        <CardHeader title="Delete account" subtitle="Close your sign-in and remove personal reflections" icon={<Trash2 className="h-5 w-5" />} />
        <div className="space-y-3 p-5">
          <p className="text-sm text-brand-600 dark:text-brand-300">
            This closes your login on every device and removes your personal check-ins and action items. L2L keeps program, session, and hours records for coaching history and billing. Team programs stay open for everyone else — if you are the last person on a team program, ask an admin to close it first.
          </p>
          <div>
            <Btn variant="danger" icon={<Trash2 className="h-4 w-4" />} onClick={() => setOpen(true)}>
              Delete my account…
            </Btn>
          </div>
        </div>
      </Card>
      {open && (
        <Modal
          title="Delete your account?"
          onClose={close}
          footer={
            <>
              <Btn variant="ghost" onClick={close} disabled={busy}>Cancel</Btn>
              <Btn type="submit" form="delete-account-form" variant="danger" icon={<Trash2 className="h-4 w-4" />} disabled={busy || !canSubmit}>
                {busy ? 'Deleting…' : 'Yes, delete my account'}
              </Btn>
            </>
          }
        >
          <form id="delete-account-form" className="space-y-4" onSubmit={onConfirm}>
            <p role="alert" className="rounded-lg bg-crimson-50 p-3 text-sm font-semibold text-crimson-700 dark:bg-crimson-900/30 dark:text-crimson-300">
              This cannot be undone. Your login will be closed and personal check-ins removed. Coaching hours and program records stay with L2L.
            </p>
            {mode === 'cloud' ? (
              <Field label="Confirm your password">
                <Input
                  type="password"
                  autoComplete="current-password"
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  autoFocus
                  required
                />
              </Field>
            ) : (
              <Field label='Type "DELETE" to confirm'>
                <Input
                  value={confirmText}
                  onChange={(e) => setConfirmText(e.target.value)}
                  placeholder="DELETE"
                  autoFocus
                  required
                />
              </Field>
            )}
            {error && <p role="alert" className="text-sm font-semibold text-crimson-700 dark:text-crimson-300">{error}</p>}
          </form>
        </Modal>
      )}
    </>
  );
}
