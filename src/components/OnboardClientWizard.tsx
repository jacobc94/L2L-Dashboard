import React from 'react';
import { ArrowRight, Building2, Check, ClipboardList, UserPlus } from 'lucide-react';
import { Btn, Field, Input, Modal, Select, cx } from './ui';
import { go, useStore } from '../store';
import { isStaffCoach } from '../hooks';
import { EngagementType } from '../types';
import { createEngagementScaffold, sendContract } from '../utils/actions';
import { addDays, parseDate, todayIso, toIsoDate } from '../utils/dates';
import { uid } from '../utils/id';
import { DEMO_CODE } from '../data/seed';
import { InviteModal } from './InviteModal';

type Step = 'org' | 'client' | 'program' | 'done';

/** Guided admin flow: organization → client → program → invite / send agreement. */
export function OnboardClientWizard({ onClose }: { onClose: () => void }) {
  const { state, mutate, mode } = useStore();
  const coaches = state.staff.filter(isStaffCoach);
  const selectableCoaches = coaches.length > 0 ? coaches : state.staff;

  const [step, setStep] = React.useState<Step>('org');
  const [orgMode, setOrgMode] = React.useState<'existing' | 'new'>(state.orgs.length ? 'existing' : 'new');
  const [orgId, setOrgId] = React.useState(state.orgs[0]?.id ?? '');
  const [orgName, setOrgName] = React.useState('');
  const [industry, setIndustry] = React.useState('');
  const [client, setClient] = React.useState({ name: '', title: '', email: '', phone: '' });
  const [type, setType] = React.useState<EngagementType>('Executive Coaching');
  const [coachId, setCoachId] = React.useState(selectableCoaches[0]?.id ?? '');
  const [start, setStart] = React.useState(addDays(todayIso(), 14));
  const [months, setMonths] = React.useState(6);
  const [hours, setHours] = React.useState(16);
  const [created, setCreated] = React.useState<{ clientId: string; engagementId: string; clientName: string; clientEmail: string; joined?: boolean } | null>(null);
  const [inviting, setInviting] = React.useState(false);
  const [sentContract, setSentContract] = React.useState(false);

  const emailTaken = [...state.clients, ...state.staff].some((p) => p.email.toLowerCase() === client.email.trim().toLowerCase());
  const orgOk = orgMode === 'existing' ? !!orgId : orgName.trim().length > 1;
  const clientOk = client.name.trim() && /.+@.+\..+/.test(client.email) && !emailTaken;
  const monthsN = Number(months);
  const hoursN = Number(hours);
  const programOk = !!coachId && hoursN > 0 && Number.isFinite(hoursN) && !!start && monthsN >= 1 && Number.isFinite(monthsN);

  React.useEffect(() => {
    setHours(type === 'Executive Coaching' ? 16 : 24);
  }, [type]);

  const createAll = () => {
    if (!programOk) return;
    const clientId = uid('c');
    const engagementId = uid('e');
    let resolvedOrg = orgId;
    const end = (() => {
      const d = parseDate(start);
      d.setMonth(d.getMonth() + monthsN);
      return toIsoDate(d);
    })();
    mutate((d) => {
      if (orgMode === 'new') {
        resolvedOrg = uid('o');
        d.orgs.push({ id: resolvedOrg, name: orgName.trim(), industry: industry.trim() || undefined });
      }
      d.clients.push({
        id: clientId,
        name: client.name.trim(),
        title: client.title.trim(),
        orgId: resolvedOrg,
        email: client.email.trim(),
        phone: client.phone.trim() || undefined,
        accessCode: DEMO_CODE,
      });
      d.engagements.push({
        id: engagementId,
        type,
        orgId: resolvedOrg,
        clientIds: [clientId],
        coachId,
        status: 'Pre-program',
        phase: 'Identify',
        startDate: start,
        endDate: end,
        contractedHours: hoursN,
        goals: [],
        checkInDay: 1,
        title: type === 'Executive Coaching' ? `Executive Coaching — ${client.name.trim()}` : `${d.orgs.find((o) => o.id === resolvedOrg)?.name} — ${type}`,
      });
      createEngagementScaffold(d, engagementId);
    });
    setCreated({ clientId, engagementId, clientName: client.name.trim(), clientEmail: client.email.trim(), joined: false });
    setStep('done');
  };

  const sendAgreement = () => {
    if (!created) return;
    mutate((d) => {
      const c = d.contracts.find((x) => x.engagementId === created.engagementId && x.status === 'draft');
      if (c) sendContract(d, c.id, d.staff.find((s) => s.id === coachId)?.name ?? 'L2L');
    });
    setSentContract(true);
  };

  const steps: Array<{ id: Step; label: string }> = [
    { id: 'org', label: 'Organization' },
    { id: 'client', label: 'Client' },
    { id: 'program', label: 'Program' },
    { id: 'done', label: 'Finish' },
  ];

  return (
    <>
      <Modal
        title="Onboard a new client"
        wide
        onClose={onClose}
        footer={
          step === 'done' ? (
            <>
              <Btn variant="secondary" onClick={() => created && go(`/engagements/${created.engagementId}`)}>Open program</Btn>
              <Btn variant="accent" onClick={onClose}>Done</Btn>
            </>
          ) : (
            <>
              <Btn variant="ghost" onClick={onClose}>Cancel</Btn>
              {step !== 'org' && (
                <Btn variant="secondary" onClick={() => setStep(step === 'program' ? 'client' : 'org')}>Back</Btn>
              )}
              {step === 'org' && <Btn variant="accent" disabled={!orgOk} icon={<ArrowRight className="h-4 w-4" />} onClick={() => setStep('client')}>Next</Btn>}
              {step === 'client' && <Btn variant="accent" disabled={!clientOk} icon={<ArrowRight className="h-4 w-4" />} onClick={() => setStep('program')}>Next</Btn>}
              {step === 'program' && <Btn variant="accent" disabled={!programOk} icon={<Check className="h-4 w-4" />} onClick={createAll}>Create program</Btn>}
            </>
          )
        }
      >
        <ol className="mb-5 flex flex-wrap gap-2">
          {steps.map((s, i) => {
            const active = s.id === step;
            const done = steps.findIndex((x) => x.id === step) > i;
            return (
              <li key={s.id} className={cx('rounded-full px-3 py-1 text-xs font-bold ring-1 ring-inset', active ? 'bg-brand-800 text-white ring-brand-800' : done ? 'bg-emerald-50 text-emerald-800 ring-emerald-200' : 'bg-brand-50 text-brand-500 ring-brand-100')}>
                {i + 1}. {s.label}
              </li>
            );
          })}
        </ol>

        {step === 'org' && (
          <div className="space-y-4">
            <p className="text-sm text-brand-600 dark:text-brand-200">Start with the company or group this person belongs to.</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={!state.orgs.length} onClick={() => setOrgMode('existing')} className={cx('rounded-lg px-3 py-2 text-sm font-bold ring-1 ring-inset', orgMode === 'existing' ? 'bg-brand-800 text-white ring-brand-800' : 'bg-white text-brand-700 ring-brand-200 dark:bg-brand-950 dark:text-brand-100')}>Use existing</button>
              <button type="button" onClick={() => setOrgMode('new')} className={cx('rounded-lg px-3 py-2 text-sm font-bold ring-1 ring-inset', orgMode === 'new' ? 'bg-brand-800 text-white ring-brand-800' : 'bg-white text-brand-700 ring-brand-200 dark:bg-brand-950 dark:text-brand-100')}>Add new organization</button>
            </div>
            {orgMode === 'existing' ? (
              <Field label="Organization"><Select value={orgId} onChange={(e) => setOrgId(e.target.value)}>{state.orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</Select></Field>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Organization name"><Input value={orgName} onChange={(e) => setOrgName(e.target.value)} autoFocus placeholder="Acme Corp" /></Field>
                <Field label="Industry (optional)"><Input value={industry} onChange={(e) => setIndustry(e.target.value)} /></Field>
              </div>
            )}
          </div>
        )}

        {step === 'client' && (
          <div className="grid gap-4 sm:grid-cols-2">
            <p className="text-sm text-brand-600 dark:text-brand-200 sm:col-span-2">Their email is how they’ll sign in to the portal.</p>
            <Field label="Full name"><Input value={client.name} onChange={(e) => setClient({ ...client, name: e.target.value })} autoFocus /></Field>
            <Field label="Job title"><Input value={client.title} onChange={(e) => setClient({ ...client, title: e.target.value })} /></Field>
            <Field label="Email (sign-in)" className="sm:col-span-2" hint={emailTaken ? 'That email is already used by someone else.' : undefined}>
              <Input type="email" value={client.email} onChange={(e) => setClient({ ...client, email: e.target.value })} />
            </Field>
            <Field label="Phone (optional)" className="sm:col-span-2"><Input value={client.phone} onChange={(e) => setClient({ ...client, phone: e.target.value })} /></Field>
          </div>
        )}

        {step === 'program' && (
          <div className="grid gap-4 sm:grid-cols-2">
            <p className="text-sm text-brand-600 dark:text-brand-200 sm:col-span-2">We’ll create a Getting started checklist and a draft coaching agreement automatically.</p>
            <Field label="Program type"><Select value={type} onChange={(e) => setType(e.target.value as EngagementType)}><option>Executive Coaching</option><option>Team Coaching</option><option>Leadership Cohort</option></Select></Field>
            <Field label="Coach"><Select value={coachId} onChange={(e) => setCoachId(e.target.value)}>{selectableCoaches.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
            <Field label="Start date"><Input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
            <Field label="Length (months)" hint={!Number.isFinite(monthsN) || monthsN < 1 ? 'Enter at least 1 month.' : undefined}>
              <Input type="number" min={1} step={1} value={Number.isFinite(months) ? months : ''} onChange={(e) => setMonths(e.target.value === '' ? Number.NaN : Number(e.target.value))} />
            </Field>
            <Field label="Contracted hours" className="sm:col-span-2" hint={!Number.isFinite(hoursN) || hoursN <= 0 ? 'Enter hours greater than 0.' : undefined}>
              <Input type="number" min={1} value={Number.isFinite(hours) ? hours : ''} onChange={(e) => setHours(e.target.value === '' ? Number.NaN : Number(e.target.value))} />
            </Field>
          </div>
        )}

        {step === 'done' && created && (
          <div className="space-y-4">
            <div className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-900 ring-1 ring-inset ring-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-200 dark:ring-emerald-800">
              <p className="flex items-center gap-2 font-bold"><Check className="h-4 w-4" />{created.clientName} is set up</p>
              <p className="mt-1">Program, checklist, and draft agreement are ready. Finish with an invite and (optionally) send the agreement.</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-brand-100 p-4 dark:border-brand-800">
                <p className="flex items-center gap-2 font-display text-sm font-bold"><UserPlus className="h-4 w-4 text-crimson-600" />Invite to the portal</p>
                <p className="mt-1 text-xs text-brand-500">{mode === 'cloud' ? `Send ${created.clientName} a one-time link so they can choose a password.` : 'Invites are available in live mode after deploy.'}</p>
                {mode === 'cloud' && <Btn className="mt-3" size="sm" variant="accent" onClick={() => setInviting(true)}>Create invite</Btn>}
              </div>
              <div className="rounded-xl border border-brand-100 p-4 dark:border-brand-800">
                <p className="flex items-center gap-2 font-display text-sm font-bold"><ClipboardList className="h-4 w-4 text-crimson-600" />Coaching agreement</p>
                <p className="mt-1 text-xs text-brand-500">{sentContract ? 'Sent for signature — they’ll see it in Agreement.' : 'Send the draft agreement for their electronic signature.'}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {!sentContract && <Btn size="sm" variant="accent" onClick={sendAgreement}>Send for signature</Btn>}
                  <Btn size="sm" variant="secondary" onClick={() => go(`/engagements/${created.engagementId}/contract`)}>Review terms</Btn>
                </div>
              </div>
            </div>
            <p className="flex items-center gap-2 text-xs text-brand-400"><Building2 className="h-3.5 w-3.5" />You can customize their portal later under “What clients see”.</p>
          </div>
        )}
      </Modal>
      {inviting && created && (
        <InviteModal
          person={{ id: created.clientId, name: created.clientName, email: created.clientEmail, joined: created.joined }}
          onClose={() => setInviting(false)}
        />
      )}
    </>
  );
}
