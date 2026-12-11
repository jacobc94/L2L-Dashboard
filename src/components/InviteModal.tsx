import React from 'react';
import { Check, Copy, Mail } from 'lucide-react';
import { Badge, Btn, Modal } from './ui';
import { api, ApiError } from '../api';
import { useStore } from '../store';

interface Result { code: string; link: string; expires: string; emailed: boolean }

/** Admin creates a one-time invite (also the way to reset a forgotten passcode). Only meaningful with the live server. */
export function InviteModal({ person, onClose }: { person: { id: string; name: string; email: string; joined?: boolean }; onClose: () => void }) {
  const { canEmail, refresh, state } = useStore();
  const [result, setResult] = React.useState<Result | null>(null);
  const [error, setError] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [copied, setCopied] = React.useState<'code' | 'link' | 'message' | null>(null);

  const create = async (sendEmail: boolean) => {
    setBusy(true); setError('');
    try { setResult((await api<Result>('auth/invite', { body: { userId: person.id, sendEmail } })).data); await refresh(); }
    catch (e) { setError(e instanceof ApiError ? e.message : 'Could not reach the server.'); }
    setBusy(false);
  };
  const copy = (what: 'code' | 'link' | 'message', text: string) => {
    navigator.clipboard?.writeText(text);
    setCopied(what);
    setTimeout(() => setCopied(null), 1800);
  };

  const first = person.name.split(' ')[0];
  const pasteMessage = result
    ? `Hi ${first},\n\nYou're invited to the ${state.settings.orgName} coaching portal. Open this link to choose your password (it works once and expires in 7 days):\n\n${result.link}\n\nOr go to the portal and use invite code ${result.code} with your email ${person.email}.\n\nQuestions? Reply to this message or call ${state.settings.phone}.\n\n— ${state.settings.orgName}`
    : '';

  return (
    <Modal title={person.joined ? `Reset password — ${person.name}` : `Invite ${person.name}`} onClose={onClose} footer={<Btn variant="secondary" onClick={onClose}>Done</Btn>}>
      {!result ? (
        <>
          <p className="text-sm text-brand-600 dark:text-brand-200">{person.joined ? 'This creates a one-time code so they can choose a new password. Their current password keeps working until they use it.' : 'This creates a one-time invite code. They use it to choose their own password — you never see or set it.'}</p>
          <p className="mt-2 text-sm text-brand-500 dark:text-brand-300">For <b>{person.email}</b>. The code works once and expires in 7 days.</p>
          {error && <p role="alert" className="mt-3 rounded-lg bg-crimson-50 p-3 text-sm font-semibold text-crimson-700 dark:bg-crimson-900/40 dark:text-crimson-300">{error}</p>}
          <div className="mt-5 flex flex-wrap gap-2">
            <Btn variant="accent" disabled={busy} onClick={() => create(false)}>Create invite</Btn>
            {canEmail && <Btn variant="secondary" disabled={busy} icon={<Mail className="h-4 w-4" />} onClick={() => create(true)}>Create & email it</Btn>}
          </div>
        </>
      ) : (
        <div className="space-y-4">
          {result.emailed && <Badge tone="green">Emailed to {person.email}</Badge>}
          <div>
            <p className="label">Invite code (shown once)</p>
            <div className="flex items-center gap-2"><code className="flex-1 rounded-lg bg-brand-50 px-3 py-2 font-mono text-lg font-bold tracking-widest dark:bg-brand-950 dark:text-brand-50">{result.code}</code><Btn variant="secondary" size="sm" icon={copied === 'code' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} onClick={() => copy('code', result.code)}>{copied === 'code' ? 'Copied' : 'Copy'}</Btn></div>
          </div>
          <div>
            <p className="label">Or send this link</p>
            <div className="flex items-center gap-2"><input readOnly aria-label="Invite link" className="field text-xs" value={result.link} onFocus={(e) => e.currentTarget.select()} /><Btn variant="secondary" size="sm" icon={copied === 'link' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} onClick={() => copy('link', result.link)}>{copied === 'link' ? 'Copied' : 'Copy'}</Btn></div>
          </div>
          <div className="rounded-xl border border-brand-100 bg-sand-50 p-3 dark:border-brand-800 dark:bg-brand-950/50">
            <p className="text-xs font-bold text-brand-700 dark:text-brand-200">Ready-to-paste message (email or text)</p>
            <pre className="mt-2 max-h-40 overflow-y-auto whitespace-pre-wrap font-sans text-xs text-brand-600 dark:text-brand-300">{pasteMessage}</pre>
            <Btn className="mt-2" size="sm" variant="accent" icon={copied === 'message' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} onClick={() => copy('message', pasteMessage)}>
              {copied === 'message' ? 'Copied message' : 'Copy message'}
            </Btn>
          </div>
          <p className="text-xs text-brand-400 dark:text-brand-300">Expires {new Date(result.expires).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}. Treat it like a password: send it privately.</p>
        </div>
      )}
    </Modal>
  );
}
