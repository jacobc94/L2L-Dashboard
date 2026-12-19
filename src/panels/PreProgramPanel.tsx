import React from 'react';
import { CheckCircle2, Circle, ClipboardList, ExternalLink, FileSignature, FileText, Paperclip, Plus, Trash2, X } from 'lucide-react';
import { Badge, Btn, Card, CardHeader, Empty, Field, Input, Modal, Progress, Select, Textarea, cx } from '../components/ui';
import { useStore, go } from '../store';
import { useDirectory, useViewer } from '../hooks';
import { Engagement, PreTask, PreTaskKind } from '../types';
import { deleteReport, openReport, uploadReport } from '../api';
import { diffDays, fmtDate, todayIso } from '../utils/dates';
import { setTaskDone } from '../utils/actions';
import { uid } from '../utils/id';
import { safeHttpUrl } from '../utils/safeUrl';

export function PreProgramPanel({ engagement }: { engagement: Engagement }) {
  const { state, mutate } = useStore();
  const v = useViewer();
  const dir = useDirectory();
  const [adding, setAdding] = React.useState(false);
  const tasks = state.preTasks.filter((t) => t.engagementId === engagement.id);
  const done = tasks.filter((t) => t.done).length;
  const pct = tasks.length ? (done / tasks.length) * 100 : 0;
  const today = todayIso();
  const daysToStart = diffDays(engagement.startDate, today);
  const isTeam = engagement.clientIds.length > 1;

  const canToggle = (t: PreTask) => v.isStaff || (t.assignee === 'client' && (!t.clientId || t.clientId === v.id));
  const mine = v.role === 'client' ? tasks.filter((t) => t.assignee === 'client' && (!t.clientId || t.clientId === v.id)) : [];
  const ordered = [...tasks].sort((a, b) => Number(a.done) - Number(b.done) || (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9'));

  return (
    <Card data-tour="preprogram-panel">
      <CardHeader
        title="Getting started"
        subtitle={engagement.status === 'Pre-program' ? (daysToStart > 0 ? `Program starts in ${daysToStart} day${daysToStart === 1 ? '' : 's'} (${fmtDate(engagement.startDate)})` : 'Program starts soon') : `${done} of ${tasks.length} steps complete`}
        icon={<ClipboardList className="h-5 w-5" />}
        action={v.isStaff && <Btn size="sm" variant="secondary" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => setAdding(true)}>Add step</Btn>}
      />
      <div className="px-5 pt-4">
        <div className="mb-1 flex justify-between text-xs font-bold text-brand-500"><span>{done}/{tasks.length} done</span><span>{Math.round(pct)}%</span></div>
        <Progress value={pct} tone={pct === 100 ? 'green' : 'teal'} />
        {v.role === 'client' && mine.length > 0 && mine.every((t) => t.done) && (
          <p className="mt-3 text-sm font-semibold text-emerald-700">You've finished everything on your side — nice work. 🎉</p>
        )}
      </div>
      {tasks.length === 0 ? (
        <Empty title="No steps yet" hint="Add the steps this client needs before the first session." />
      ) : (
        <ul className="divide-y divide-brand-50 pt-3">
          {ordered.map((t) => {
            const dueIn = t.dueDate ? diffDays(t.dueDate, today) : null;
            const overdue = !t.done && dueIn != null && dueIn < 0;
            const person = t.clientId ? dir.client(t.clientId)?.name : undefined;
            const toggleable = canToggle(t) && t.kind !== 'contract';
            return (
              <li key={t.id} className="flex items-start gap-3 px-5 py-3.5">
                <button
                  aria-label={t.done ? `Mark "${t.title}" not done` : `Mark "${t.title}" done`}
                  disabled={!toggleable}
                  onClick={() => mutate((d) => setTaskDone(d, t.id, !t.done))}
                  className={cx('mt-0.5 shrink-0 rounded-full', toggleable ? 'hover:scale-110' : 'cursor-default')}
                >
                  {t.done ? <CheckCircle2 className="h-5 w-5 text-emerald-500" /> : <Circle className={cx('h-5 w-5', overdue ? 'text-crimson-500' : 'text-brand-300')} />}
                </button>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={cx('font-bold', t.done && 'text-brand-400 line-through')}>{t.title}</span>
                    {isTeam && person && <Badge tone="neutral">{person}</Badge>}
                    {t.assignee !== 'client' && <Badge tone="blue">{t.assignee === 'coach' ? 'Coach task' : 'Admin task'}</Badge>}
                    {overdue && <Badge tone="crimson">Overdue</Badge>}
                  </div>
                  <p className="mt-0.5 text-sm text-brand-500">{t.description}</p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-brand-400">
                    {t.dueDate && !t.done && <span>Due {fmtDate(t.dueDate)}</span>}
                    {t.done && t.completedAt && <span>Completed {fmtDate(t.completedAt)}</span>}
                    {t.kind === 'contract' && !t.done && <button className="inline-flex items-center gap-1 font-bold text-crimson-700 hover:underline" onClick={() => go(v.isStaff ? `/engagements/${engagement.id}/contract` : '/contract')}><FileSignature className="h-3.5 w-3.5" />Open agreement</button>}
                    {safeHttpUrl(t.link) && !t.done && <a className="inline-flex items-center gap-1 font-bold text-crimson-700 hover:underline" href={safeHttpUrl(t.link)} target="_blank" rel="noreferrer"><ExternalLink className="h-3.5 w-3.5" />Learn about this assessment</a>}
                  </div>
                  {t.kind === 'assessment' && <TaskReports engagement={engagement} task={t} />}
                </div>
                {v.isStaff && (
                  <button
                    aria-label={`Delete ${t.title}`}
                    disabled={Boolean(t.files?.length)}
                    title={t.files?.length ? 'Remove the attached reports before deleting this step.' : undefined}
                    className={cx('rounded p-1 text-brand-300', t.files?.length ? 'cursor-not-allowed opacity-40' : 'hover:bg-crimson-50 hover:text-crimson-600')}
                    onClick={() => mutate((d) => { d.preTasks = d.preTasks.filter((x) => x.id !== t.id); })}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {adding && <AddTaskModal engagement={engagement} onClose={() => setAdding(false)} />}
    </Card>
  );
}

const fmtSize = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** Report PDFs on an assessment step: everyone who can see the step can open them; staff attach and remove them. */
export function TaskReports({ engagement, task }: { engagement: Engagement; task: PreTask }) {
  const { mode, refresh } = useStore();
  const v = useViewer();
  const input = React.useRef<HTMLInputElement>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const files = task.files ?? [];
  const live = mode === 'cloud';
  if (!files.length && !v.isStaff) return null;

  const onPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (!picked.length) return;
    setBusy(true); setError(null);
    try {
      for (const f of picked) {
        const err = await uploadReport(engagement.id, task.id, f);
        if (err) { setError(`${f.name}: ${err}`); break; }
      }
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-2 space-y-1.5">
      {files.length > 0 && (
        <ul className="space-y-1" aria-label={`Reports for ${task.title}`}>
          {files.map((f) => (
            <li key={f.id} className="flex items-center gap-2 rounded-lg bg-brand-50 px-3 py-2 text-sm dark:bg-brand-800/60">
              <FileText className="h-4 w-4 shrink-0 text-crimson-600" />
              <button
                className="min-w-0 flex-1 truncate text-left font-bold text-brand-800 hover:underline dark:text-brand-100"
                title={`Open ${f.name}`}
                onClick={async () => { setError(await openReport(engagement.id, f.id, f.name)); }}
              >{f.name}</button>
              <span className="shrink-0 text-xs text-brand-400">{fmtSize(f.size)} · {fmtDate(f.uploadedAt.slice(0, 10))}</span>
              {v.isStaff && (
                <button aria-label={`Remove ${f.name}`} className="rounded p-1 text-brand-300 hover:bg-crimson-50 hover:text-crimson-600" disabled={busy} onClick={async () => {
                  if (!window.confirm(`Remove "${f.name}"? The client will no longer be able to open it.`)) return;
                  setBusy(true);
                  try {
                    setError(await deleteReport(engagement.id, f.id));
                    await refresh();
                  } finally {
                    setBusy(false);
                  }
                }}><X className="h-4 w-4" /></button>
              )}
            </li>
          ))}
        </ul>
      )}
      {v.isStaff && (
        live ? (
          <>
            <input ref={input} type="file" accept="application/pdf,.pdf" multiple className="hidden" onChange={onPick} aria-label={`Attach a report to ${task.title}`} />
            <Btn size="sm" variant="secondary" icon={<Paperclip className="h-3.5 w-3.5" />} disabled={busy} onClick={() => input.current?.click()}>
              {busy ? 'Uploading…' : files.length ? 'Attach another report' : 'Attach report (PDF)'}
            </Btn>
            {task.assignee === 'client' && <p className="text-xs text-brand-400">{task.clientId ? 'Only this person sees it.' : engagement.clientIds.length > 1 ? 'Everyone on this team sees it.' : 'Your client sees it here.'}</p>}
          </>
        ) : (
          <p className="text-xs text-brand-400">Attaching reports works in the live portal, not the demo.</p>
        )
      )}
      {error && <p role="alert" className="text-xs font-semibold text-crimson-700">{error}</p>}
    </div>
  );
}

function AddTaskModal({ engagement, onClose }: { engagement: Engagement; onClose: () => void }) {
  const { mutate } = useStore();
  const dir = useDirectory();
  const [title, setTitle] = React.useState('');
  const [desc, setDesc] = React.useState('');
  const [assignee, setAssignee] = React.useState<'client' | 'coach'>('client');
  const [due, setDue] = React.useState('');
  const [who, setWho] = React.useState('');
  const [kind, setKind] = React.useState<PreTaskKind>('custom');
  const people = dir.clientsOf(engagement);
  return (
    <Modal title="Add a getting-started step" onClose={onClose} footer={<><Btn variant="ghost" onClick={onClose}>Cancel</Btn><Btn variant="accent" disabled={!title.trim()} onClick={() => {
      mutate((d) => d.preTasks.push({ id: uid('t'), engagementId: engagement.id, title: title.trim(), description: desc.trim(), kind, assignee, clientId: assignee === 'client' && who ? who : undefined, dueDate: due || undefined, done: false }));
      onClose();
    }}>Add step</Btn></>}>
      <div className="space-y-4">
        <Field label="Step"><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Share your org chart" autoFocus /></Field>
        <Field label="Type"><Select value={kind} onChange={(e) => setKind(e.target.value as PreTaskKind)}><option value="custom">General step</option><option value="assessment">Assessment (can hold report PDFs)</option></Select></Field>
        <Field label="Details"><Textarea rows={2} value={desc} onChange={(e) => setDesc(e.target.value)} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Assigned to"><Select value={assignee} onChange={(e) => setAssignee(e.target.value as 'client' | 'coach')}><option value="client">Client</option><option value="coach">Coach</option></Select></Field>
          <Field label="Due"><Input type="date" value={due} onChange={(e) => setDue(e.target.value)} /></Field>
        </div>
        {assignee === 'client' && people.length > 1 && (
          <Field label="For"><Select value={who} onChange={(e) => setWho(e.target.value)}><option value="">Whole team (primary contact)</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
        )}
      </div>
    </Modal>
  );
}
