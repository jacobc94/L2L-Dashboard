import React from 'react';
import { ArrowRight, CalendarClock, CheckCircle2, ClipboardCheck, FileSignature, MessageSquare, Sparkles, X } from 'lucide-react';
import { Btn, Card, cx } from './ui';
import { go, useStore } from '../store';
import { useViewer } from '../hooks';
import { Engagement } from '../types';

const dismissKey = (userId: string, engagementId: string) => `l2l_start_here_dismissed:${userId}:${engagementId}`;

interface Step {
  id: string;
  title: string;
  detail: string;
  href: string;
  done: boolean;
  icon: React.ReactNode;
}

/** Guided first-week checklist for clients — shown until the core steps are done or dismissed. */
export function StartHereChecklist({ engagement }: { engagement: Engagement }) {
  const { state } = useStore();
  const v = useViewer();
  const [dismissed, setDismissed] = React.useState(() => {
    try { return localStorage.getItem(dismissKey(v.id, engagement.id)) === '1'; } catch { return false; }
  });

  const contract = [...state.contracts].reverse().find((c) => c.engagementId === engagement.id && c.status !== 'void');
  const isSigner = engagement.clientIds[0] === v.id;
  const needsSign = !!contract && contract.status === 'sent' && isSigner;
  const clientTasks = state.preTasks.filter((t) => t.engagementId === engagement.id && t.assignee === 'client' && (!t.clientId || t.clientId === v.id));
  const openTasks = clientTasks.filter((t) => !t.done);
  const upcoming = state.sessions.some((s) => s.engagementId === engagement.id && (s.status === 'scheduled' || s.status === 'requested'));
  const hasMet = state.sessions.some((s) => s.engagementId === engagement.id && s.status === 'completed');
  const bookDone = upcoming || hasMet;
  const messaged = state.messages.some((m) => m.engagementId === engagement.id && m.fromId === v.id);

  const steps: Step[] = [
    {
      id: 'sign',
      title: needsSign ? 'Sign your coaching agreement' : 'Review your agreement',
      detail: needsSign ? 'Takes about two minutes — your program can’t fully start until this is signed.' : contract?.status === 'signed' ? 'You’re all set.' : 'Your coach will send it when it’s ready.',
      href: '/contract',
      done: !isSigner || contract?.status === 'signed',
      icon: <FileSignature className="h-4 w-4" />,
    },
    {
      id: 'checklist',
      title: 'Finish Getting started',
      detail: openTasks.length === 0 ? 'Every pre-program step is done.' : `${openTasks.length} step${openTasks.length === 1 ? '' : 's'} left on your checklist.`,
      href: '/program',
      done: openTasks.length === 0 || engagement.status !== 'Pre-program',
      icon: <ClipboardCheck className="h-4 w-4" />,
    },
    {
      id: 'book',
      title: upcoming ? 'Session booked' : hasMet ? 'First session done' : 'Book your first session',
      detail: upcoming
        ? 'You can manage or reschedule anytime under Sessions.'
        : hasMet
          ? 'You can book another session anytime under Sessions.'
          : 'Pick a time that works — your coach will confirm.',
      href: '/sessions',
      done: bookDone,
      icon: <CalendarClock className="h-4 w-4" />,
    },
    {
      id: 'message',
      title: 'Say hello to your coach',
      detail: messaged ? 'Nice — keep using Messages anytime between sessions.' : 'A short note helps them prep for your kickoff.',
      href: '/messages',
      done: messaged,
      icon: <MessageSquare className="h-4 w-4" />,
    },
  ];

  const remaining = steps.filter((s) => !s.done).length;
  const allDone = remaining === 0;

  if (dismissed || (allDone && engagement.status === 'Active')) return null;

  const dismiss = () => {
    try { localStorage.setItem(dismissKey(v.id, engagement.id), '1'); } catch { /* ignore */ }
    setDismissed(true);
  };

  return (
    <Card data-tour="start-here" className="mb-5 overflow-hidden border-crimson-200 dark:border-crimson-800">
      <div className="flex flex-wrap items-start justify-between gap-3 bg-crimson-50 px-5 py-4 dark:bg-crimson-950/50">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-full bg-crimson-600 text-white"><Sparkles className="h-4 w-4" /></span>
          <div>
            <p className="font-display font-bold text-crimson-900 dark:text-crimson-100">Start here</p>
            <p className="text-sm text-crimson-800 dark:text-crimson-200">
              {allDone ? 'You’re ready — great work.' : `${remaining} quick step${remaining === 1 ? '' : 's'} to get your coaching underway.`}
            </p>
          </div>
        </div>
        <button type="button" aria-label="Dismiss start-here checklist" onClick={dismiss} className="rounded-lg p-1.5 text-crimson-700 hover:bg-crimson-100 dark:text-crimson-300 dark:hover:bg-crimson-900">
          <X className="h-4 w-4" />
        </button>
      </div>
      <ul className="divide-y divide-brand-50 dark:divide-brand-800">
        {steps.map((s) => (
          <li key={s.id}>
            <button
              type="button"
              onClick={() => go(s.href)}
              className={cx('flex w-full items-center gap-3 px-5 py-3.5 text-left transition hover:bg-brand-50 dark:hover:bg-brand-800/60', s.done && 'opacity-70')}
            >
              <span className={cx('flex h-8 w-8 shrink-0 items-center justify-center rounded-full', s.done ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300' : 'bg-brand-100 text-brand-700 dark:bg-brand-800 dark:text-brand-200')}>
                {s.done ? <CheckCircle2 className="h-4 w-4" /> : s.icon}
              </span>
              <span className="min-w-0 flex-1">
                <span className={cx('block text-sm font-bold', s.done && 'line-through')}>{s.title}</span>
                <span className="block text-xs text-brand-500 dark:text-brand-300">{s.detail}</span>
              </span>
              {!s.done && <ArrowRight className="h-4 w-4 shrink-0 text-brand-300" />}
            </button>
          </li>
        ))}
      </ul>
      {allDone && (
        <div className="border-t border-brand-50 px-5 py-3 dark:border-brand-800">
          <Btn size="sm" variant="secondary" onClick={dismiss}>Got it — hide this</Btn>
        </div>
      )}
    </Card>
  );
}
