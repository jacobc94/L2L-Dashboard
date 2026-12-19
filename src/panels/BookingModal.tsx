import React from 'react';
import { AlertTriangle, CalendarCheck, Check, ChevronLeft, ChevronRight, Clock, Globe2, MessageSquare, Video } from 'lucide-react';
import { Btn, Field, Input, Modal, Select, cx } from '../components/ui';
import { go, useStore } from '../store';
import { useViewer } from '../hooks';
import { AppState, Engagement, Session, SessionMode, SessionType } from '../types';
import { openSlots } from '../utils/slots';
import { DAY_SHORT, addDays, addMinutes, fmtDate, fmtDateTime, fmtHours, fmtTime, nowIso, parseDate, timezoneLabel, todayIso, toIsoDate } from '../utils/dates';
import { summarizeHours } from '../utils/hours';
import { bookSession, rescheduleSession } from '../utils/actions';

const CLIENT_TYPES: SessionType[] = ['Kickoff', 'Coaching Session', 'Check-in Call', 'Consultation'];
const STAFF_TYPES: SessionType[] = ['Kickoff', 'Coaching Session', 'Check-in Call', 'Team Session', 'Debrief', 'Wrap-up', 'Consultation'];
const DEFAULT_MIN: Partial<Record<SessionType, number>> = { 'Check-in Call': 30, Consultation: 30, Kickoff: 90, 'Team Session': 180, Debrief: 120, 'Wrap-up': 60 };

export function BookingModal({ engagement, existing, onClose, onDone, initialType, prepareBooking, bookingFor }: { engagement: Engagement; existing?: Session; onClose: () => void; onDone?: (msg: string) => void; initialType?: SessionType; bookingFor?: string; prepareBooking?: (draft: AppState, start: string) => void }) {
  const { state, mutate } = useStore();
  const v = useViewer();
  const coach = state.staff.find((s) => s.id === engagement.coachId);
  const isTeam = engagement.type !== 'Executive Coaching';

  const [type, setType] = React.useState<SessionType>(existing?.type ?? initialType ?? (engagement.status === 'Pre-program' ? 'Kickoff' : isTeam && v.isStaff ? 'Team Session' : 'Coaching Session'));
  const [duration, setDuration] = React.useState(existing?.durationMin ?? DEFAULT_MIN[type] ?? state.settings.defaultSessionMinutes);
  const [mode, setMode] = React.useState<SessionMode>(existing?.mode ?? 'Zoom');
  const [location, setLocation] = React.useState(existing?.location ?? '');
  const [slot, setSlot] = React.useState<string>('');
  const [custom, setCustom] = React.useState(false);
  const [customVal, setCustomVal] = React.useState('');
  const [day, setDay] = React.useState<string>('');
  const [month, setMonth] = React.useState('');
  const [details, setDetails] = React.useState(false);

  // Existing session shouldn't block its own slot while rescheduling
  const others = React.useMemo(() => state.sessions.filter((s) => s.id !== existing?.id), [state.sessions, existing]);
  const slots = React.useMemo(() => (coach ? openSlots(coach, others, duration, state.settings) : []), [coach, others, duration, state.settings]);
  const availableDays = new Set(slots.map((s) => s.start.slice(0, 10)));
  const today = todayIso();
  const firstMonth = today.slice(0, 7);
  const lastMonth = addDays(today, state.settings.bookingWindowDays).slice(0, 7);
  const visibleMonth = month && month >= firstMonth && month <= lastMonth
    ? month
    : slots[0]?.start.slice(0, 7) ?? firstMonth;
  const monthStart = parseDate(`${visibleMonth}-01`);
  const monthLength = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 0).getDate();
  const activeDay = day.startsWith(visibleMonth) && availableDays.has(day) ? day : '';
  const daySlots = slots.filter((s) => s.start.slice(0, 10) === activeDay);
  const moveMonth = (offset: number) => {
    setMonth(toIsoDate(new Date(monthStart.getFullYear(), monthStart.getMonth() + offset, 1)).slice(0, 7));
    setDay('');
    setSlot('');
  };

  const hours = summarizeHours(engagement, state.sessions.filter((s) => s.id !== existing?.id));
  const over = !existing && duration / 60 > hours.unbooked + 1e-9;
  const chosen = custom ? customVal : daySlots.find((s) => s.start === slot)?.start;
  const types = v.isStaff ? STAFF_TYPES : CLIENT_TYPES.filter((t) => t !== 'Kickoff' || engagement.status === 'Pre-program');
  const approval = v.role === 'client' && state.settings.requireApproval;
  const simple = v.role === 'client';
  const coachFirst = coach?.name.split(' ')[0] ?? 'your coach';
  const isOwnCoach = Boolean(coach && coach.id === v.id);
  const lengthLabel = duration >= 60 ? `${fmtHours(duration / 60)} hr` : `${duration} min`;
  const customTimeInPast = custom && Boolean(customVal) && customVal < nowIso();
  const customTimeOverlaps = custom && Boolean(customVal) && Boolean(coach) && others.some((s) =>
    s.coachId === coach!.id && (s.status === 'scheduled' || s.status === 'requested')
    && customVal < addMinutes(s.start, s.durationMin) && s.start < addMinutes(customVal, duration)
  );
  const timeHeading = v.role === 'client'
    ? `Pick a time with ${coachFirst}`
    : custom
      ? 'Custom date & time'
      : isOwnCoach
        ? 'Your open times'
        : `${coachFirst}'s open times`;

  const confirm = () => {
    if (!chosen || !coach || customTimeInPast || customTimeOverlaps) return;
    let msg = '';
    mutate((d) => {
      if (existing) {
        rescheduleSession(d, existing.id, chosen, v.role, v.id);
        msg = approval || (existing.status === 'requested' && existing.coachId !== v.id)
          ? `New time requested. ${coachFirst} will confirm before it's on ${v.role === 'client' ? 'your' : 'the'} calendar.`
          : 'Session moved.';
      } else {
        prepareBooking?.(d, chosen);
        bookSession(d, {
          engagementId: engagement.id, coachId: coach.id, type, mode, start: chosen, durationMin: duration,
          location: mode === 'On-site' ? location || undefined : undefined, requestedBy: v.role === 'client' ? 'client' : 'coach',
        });
        msg = approval ? `Request sent. ${coachFirst} will confirm before it's on your calendar.` : 'Session booked.';
      }
    });
    onDone?.(msg);
    onClose();
  };

  return (
    <Modal
      title={existing ? 'Reschedule session' : 'Book a session'}
      onClose={onClose}
      wide
      footer={
        <>
          {chosen && <span className="mr-auto self-center text-sm font-semibold text-brand-700 dark:text-brand-100">{fmtDateTime(chosen)}</span>}
          <Btn variant="ghost" onClick={onClose}>Cancel</Btn>
          <Btn variant="accent" onClick={confirm} disabled={!coach || !chosen || (custom && (!customVal || customTimeInPast || customTimeOverlaps))} icon={<CalendarCheck className="h-4 w-4" />}>
            {existing ? (approval ? 'Request new time' : 'Move session') : approval ? 'Request session' : 'Book session'}
          </Btn>
        </>
      }
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-brand-50 px-4 py-3 dark:bg-brand-800/70">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white text-crimson-700 dark:bg-brand-900 dark:text-crimson-400"><CalendarCheck className="h-5 w-5" /></span>
          <div>
            <p className="font-display font-bold text-brand-800 dark:text-brand-50">{type}{bookingFor && ` · ${bookingFor}`}</p>
            <p className="flex flex-wrap items-center gap-x-2 text-xs text-brand-600 dark:text-brand-200">
              {coach?.name}<span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" />{lengthLabel}</span><span>{mode}</span>
            </p>
          </div>
        </div>
        {simple && !existing && <button type="button" aria-expanded={details} className="text-sm font-bold text-crimson-700 hover:underline dark:text-crimson-400" onClick={() => setDetails((d) => !d)}>{details ? 'Hide details' : 'Change details'}</button>}
      </div>
      {!existing && (!simple || details) && (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Session type">
              <Select value={type} onChange={(e) => { const t = e.target.value as SessionType; setType(t); setDuration(DEFAULT_MIN[t] ?? state.settings.defaultSessionMinutes); setSlot(''); }}>
                {types.map((t) => <option key={t}>{t}</option>)}
              </Select>
            </Field>
            <Field label="Length">
              <Select value={duration} onChange={(e) => { setDuration(Number(e.target.value)); setSlot(''); }}>
                {[30, 45, 60, 90, 120, 180].map((m) => <option key={m} value={m}>{m >= 60 ? `${fmtHours(m / 60)} hr` : `${m} min`}</option>)}
              </Select>
            </Field>
            <Field label="Format">
              <Select value={mode} onChange={(e) => setMode(e.target.value as SessionMode)}>
                <option>Zoom</option><option>Microsoft Teams</option><option>Phone</option><option>On-site</option>
              </Select>
            </Field>
          </div>
          {mode === 'On-site' && (
            <Field label="Location" className="mt-3"><Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Address or room" /></Field>
          )}
        </>
      )}

      {over && (
        <p className="mt-3 flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-xs text-amber-800 ring-1 ring-inset ring-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:ring-amber-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          {v.isStaff
            ? `This exceeds the ${fmtHours(hours.unbooked)} hours still available in the agreement. You can still book it or adjust the agreement hours.`
            : `This is longer than the ${fmtHours(hours.unbooked)} hours still available in the agreement. Your coach may suggest adding hours.`}
        </p>
      )}

      <div className="mt-5 flex items-center justify-between gap-2">
        <h4 className="font-display text-sm font-bold dark:text-brand-50">{timeHeading}</h4>
        <span className="flex items-center gap-1 text-xs text-brand-400 dark:text-brand-300"><Globe2 className="h-3.5 w-3.5 shrink-0" />All times in {timezoneLabel(state.settings.timezone)}</span>
      </div>

      {!custom && (
        availableDays.size === 0 ? (
          <div className="mt-3 rounded-lg bg-brand-50 p-4 text-sm text-brand-600 dark:bg-brand-800/60 dark:text-brand-200">
            <p>
              No open times in the next {state.settings.bookingWindowDays} days for a {duration}-minute session.{' '}
              {isOwnCoach
                ? 'Try a shorter length, enter a custom time below, or add more hours under Availability.'
                : v.isStaff
                  ? `Try a shorter length, enter a custom time below, or ask ${coachFirst} to open more availability.`
                  : `Try a shorter length or ask ${coachFirst} to open more availability.`}
            </p>
            {v.role === 'client' && (
              <Btn className="mt-3" size="sm" variant="accent" icon={<MessageSquare className="h-3.5 w-3.5" />} onClick={() => { onClose(); go('/messages'); }}>
                Message {coachFirst}
              </Btn>
            )}
          </div>
        ) : (
          <div className="mt-3 grid overflow-hidden rounded-xl border border-brand-100 dark:border-brand-800 sm:grid-cols-[3fr,2fr]">
            <section aria-label="Choose a date" className="p-3 sm:p-4">
              <div className="mb-3 flex items-center justify-between">
                <Btn size="sm" variant="ghost" aria-label="Previous month" disabled={visibleMonth <= firstMonth} onClick={() => moveMonth(-1)}><ChevronLeft className="h-4 w-4" /></Btn>
                <h5 aria-live="polite" className="font-display text-sm font-bold">{fmtDate(`${visibleMonth}-01`, { month: 'long', year: 'numeric' })}</h5>
                <Btn size="sm" variant="ghost" aria-label="Next month" disabled={visibleMonth >= lastMonth} onClick={() => moveMonth(1)}><ChevronRight className="h-4 w-4" /></Btn>
              </div>
              <div className="grid grid-cols-7 justify-items-center gap-y-1">
                {DAY_SHORT.map((name) => <span key={name} className="py-1 text-[11px] font-semibold uppercase text-brand-500 dark:text-brand-300">{name}</span>)}
                {Array.from({ length: monthStart.getDay() }, (_, index) => <span key={`blank-${index}`} aria-hidden="true" />)}
                {Array.from({ length: monthLength }, (_, index) => {
                  const date = addDays(`${visibleMonth}-01`, index);
                  const available = availableDays.has(date);
                  const selected = activeDay === date;
                  return (
                    <button key={date} type="button" disabled={!available} aria-pressed={selected} aria-current={date === today ? 'date' : undefined}
                      aria-label={fmtDate(date, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}
                      onClick={() => { setDay(date); setSlot(''); }}
                      className={cx('grid h-9 w-9 place-items-center rounded-full text-sm transition',
                        selected ? 'bg-crimson-700 font-bold text-white' : available ? 'bg-crimson-50 font-bold text-crimson-800 hover:bg-crimson-100 dark:bg-crimson-900/50 dark:text-crimson-100' : 'text-brand-400 dark:text-brand-500',
                        date === today && 'ring-1 ring-inset ring-current')}>
                      {index + 1}
                    </button>
                  );
                })}
              </div>
            </section>
            <section aria-label="Choose a time" className="border-t border-brand-100 bg-brand-50/60 p-4 dark:border-brand-800 dark:bg-brand-950/40 sm:border-l sm:border-t-0">
              <h5 aria-live="polite" className="mb-3 text-sm font-bold">
                {activeDay ? fmtDate(activeDay, { weekday: 'long', month: 'long', day: 'numeric' }) : 'Available times'}
              </h5>
              {activeDay ? (
                <div className="grid max-h-64 grid-cols-2 gap-2 overflow-y-auto p-1 sm:grid-cols-1">
                  {daySlots.map((s) => (
                    <button key={s.start} type="button" onClick={() => setSlot(s.start)} aria-pressed={slot === s.start}
                      className={cx('relative rounded-lg border px-5 py-2 text-sm font-bold transition', slot === s.start ? 'border-crimson-700 bg-crimson-700 text-white' : 'border-brand-200 bg-white text-brand-700 hover:border-crimson-500 dark:border-brand-700 dark:bg-brand-900 dark:text-brand-100')}>
                      {fmtTime(s.start)}
                      {slot === s.start && <Check aria-hidden="true" className="absolute right-1 top-1/2 h-4 w-4 -translate-y-1/2 sm:right-3" />}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-brand-600 dark:text-brand-300">
                  {slots.some((s) => s.start.startsWith(visibleMonth)) ? 'Select a highlighted date to see its times.' : 'No times this month. Browse another month for availability.'}
                </p>
              )}
            </section>
          </div>
        )
      )}

      {v.isStaff && (
        <div className="mt-4 border-t border-brand-50 pt-3 dark:border-brand-800">
          <label className="flex items-center gap-2 text-sm text-brand-600 dark:text-brand-200">
            <input type="checkbox" checked={custom} onChange={(e) => { setCustom(e.target.checked); setSlot(''); }} className="h-4 w-4 rounded border-brand-300 accent-brand-700" />
            Enter a custom date & time (outside normal availability)
          </label>
          {custom && (
            <>
              <Input type="datetime-local" className="mt-2 max-w-xs" value={customVal} onChange={(e) => setCustomVal(e.target.value)} />
              {customTimeInPast && <p className="mt-2 text-xs font-semibold text-crimson-600">Choose a future date and time.</p>}
              {!customTimeInPast && customTimeOverlaps && <p className="mt-2 text-xs font-semibold text-crimson-600">That time overlaps another appointment.</p>}
            </>
          )}
        </div>
      )}

      {approval && (
        <p className="mt-4 flex items-start gap-2 text-sm text-brand-600 dark:text-brand-200"><Video className="mt-0.5 h-4 w-4 shrink-0" />{coachFirst} will confirm before it's on your calendar.</p>
      )}
    </Modal>
  );
}

