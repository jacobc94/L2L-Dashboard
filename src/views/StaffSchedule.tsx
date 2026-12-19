import React from 'react';
import { CalendarCheck, ChevronLeft, ChevronRight, Clock, Plus, X } from 'lucide-react';
import { Badge, Btn, Card, CardHeader, Empty, Field, Input, Modal, PageHeader, Segmented, Select, cx } from '../components/ui';
import { go, useStore } from '../store';
import { isStaffCoach, useDirectory, useMyEngagements, useViewer } from '../hooks';
import { Session, Staff } from '../types';
import { DAY_NAMES, DAY_SHORT, addDays, fmtDate, fmtDateTime, fmtTime, nowIso, parseDate, parseDateTime, todayIso, weekStart } from '../utils/dates';
import { NewClientBooking } from '../panels/NewClientBooking';
import { BookingModal } from '../panels/BookingModal';
import { setSessionStatus } from '../utils/actions';

const START_H = 7;
const END_H = 19;
const ROW = 52; // px per hour

const minutes = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };

export function SchedulePage() {
  const { state, mutate } = useStore();
  const v = useViewer();
  const dir = useDirectory();
  const engs = useMyEngagements();
  const ids = new Set(engs.map((e) => e.id));
  const coaches = state.staff.filter((s) => isStaffCoach(s) || state.engagements.some((e) => e.coachId === s.id));
  const bookableStaff = v.isAdmin
    ? (() => {
        const coaching = state.staff.filter((s) => isStaffCoach(s) || state.engagements.some((e) => e.coachId === s.id));
        return coaching.length > 0 ? coaching : state.staff;
      })()
    : state.staff.filter((s) => s.id === v.id);
  const [coachFilter, setCoachFilter] = React.useState<string>(v.isAdmin ? 'all' : v.id);
  const [view, setView] = React.useState<'week' | 'agenda'>(typeof window !== 'undefined' && window.innerWidth < 768 ? 'agenda' : 'week');
  const [wk, setWk] = React.useState(weekStart(todayIso()));
  const [choosingEngagement, setChoosingEngagement] = React.useState(false);
  const [engagementId, setEngagementId] = React.useState('');
  const [newClientBooking, setNewClientBooking] = React.useState(false);
  const [bookingId, setBookingId] = React.useState('');
  const [bookingNotice, setBookingNotice] = React.useState('');
  const bookableEngagements = engs.filter((e) => e.status !== 'Completed' && coaches.some((coach) => coach.id === e.coachId));
  const bookingEngagement = bookableEngagements.find((e) => e.id === bookingId);
  const now = nowIso();

  const sessions = state.sessions.filter((s) => ids.has(s.engagementId) && (coachFilter === 'all' || s.coachId === coachFilter) && s.status !== 'cancelled');
  const requests = sessions.filter((s) => s.status === 'requested' && s.coachId === v.id).sort((a, b) => a.start.localeCompare(b.start));
  const days = Array.from({ length: 7 }, (_, i) => addDays(wk, i));
  const shaded = coachFilter !== 'all' ? state.staff.find((s) => s.id === coachFilter) : undefined;
  const agenda = sessions.filter((s) => s.start >= now.slice(0, 10)).sort((a, b) => a.start.localeCompare(b.start));
  const label = (s: Session) => { const e = state.engagements.find((x) => x.id === s.engagementId); return e ? dir.label(e) : s.type; };

  return (
    <>
      <PageHeader title="Schedule" subtitle="All sessions, pending requests and your bookable availability." actions={
        <div className="flex flex-wrap items-center gap-2">
          <Segmented value={view} onChange={setView} options={[{ id: 'week', label: 'Week' }, { id: 'agenda', label: 'Agenda' }]} />
          <Btn variant="accent" icon={<Plus className="h-4 w-4" />} onClick={() => {
            setBookingNotice('');
            setEngagementId('');
            setChoosingEngagement(true);
          }}>Book session</Btn>
        </div>
      } />
      {bookingNotice && <p role="status" className="mb-4 rounded-lg bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200">{bookingNotice}</p>}
      {choosingEngagement && (
        <Modal title="Choose an engagement" onClose={() => setChoosingEngagement(false)} footer={
          <Btn variant="accent" disabled={!bookableEngagements.some((e) => e.id === engagementId)} onClick={() => {
            setChoosingEngagement(false);
            setBookingId(engagementId);
          }}>Choose a time</Btn>
        }>
          <Field label="Engagement">
            <Select value={engagementId} onChange={(e) => setEngagementId(e.target.value)}>
              <option value="" disabled>Select an engagement</option>
              {bookableEngagements.map((e) => <option key={e.id} value={e.id}>{dir.label(e)}{v.isAdmin ? ` · ${dir.staff(e.coachId)?.name}` : ''}</option>)}
            </Select>
          </Field>
          <Btn className="mt-4" variant="secondary" icon={<Plus className="h-4 w-4" />} onClick={() => {
            setChoosingEngagement(false);
            setNewClientBooking(true);
          }}>Book a new client</Btn>
        </Modal>
      )}
      {newClientBooking && (
        <NewClientBooking groups={bookableEngagements.filter((engagement) => engagement.type !== 'Executive Coaching')}
          coaches={bookableStaff} onClose={() => setNewClientBooking(false)} onDone={setBookingNotice} />
      )}
      {bookingEngagement && (
        <BookingModal engagement={bookingEngagement} onClose={() => setBookingId('')} onDone={setBookingNotice} />
      )}

      {requests.length > 0 && (
        <Card className="mb-5 border-amber-200">
          <CardHeader title={`${requests.length} session request${requests.length === 1 ? '' : 's'} to confirm`} icon={<CalendarCheck className="h-5 w-5" />} />
          <ul className="divide-y divide-brand-50">
            {requests.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <div className="min-w-0 flex-1"><p className="text-sm font-bold">{label(s)} <span className="font-normal text-brand-500">· {s.type}, {s.durationMin} min</span></p><p className="text-xs text-brand-500">{fmtDateTime(s.start)} · {s.mode}{v.isAdmin ? ` · ${dir.staff(s.coachId)?.name}` : ''}</p></div>
                <Btn size="sm" onClick={() => mutate((d) => setSessionStatus(d, s.id, 'scheduled'))}>Confirm</Btn>
                <Btn size="sm" variant="danger" onClick={() => mutate((d) => setSessionStatus(d, s.id, 'cancelled', 'Declined by coach'))}>Decline</Btn>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {view === 'week' && (
            <>
              <Btn size="sm" variant="secondary" aria-label="Previous week" onClick={() => setWk(addDays(wk, -7))}><ChevronLeft className="h-4 w-4" /></Btn>
              <Btn size="sm" variant="secondary" onClick={() => setWk(weekStart(todayIso()))}>Today</Btn>
              <Btn size="sm" variant="secondary" aria-label="Next week" onClick={() => setWk(addDays(wk, 7))}><ChevronRight className="h-4 w-4" /></Btn>
              <span className="ml-1 font-display text-sm font-bold">{fmtDate(days[0])} – {fmtDate(days[6], { month: 'short', day: 'numeric', year: 'numeric' })}</span>
            </>
          )}
        </div>
        {v.isAdmin && (
          <Select className="w-auto" aria-label="Coach" value={coachFilter} onChange={(e) => setCoachFilter(e.target.value)}>
            <option value="all">All coaches</option>
            {coaches.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        )}
      </div>

      {view === 'week' ? (
        <Card className="overflow-x-auto">
          <div className="min-w-[760px]">
            <div className="grid grid-cols-[52px,repeat(7,1fr)] border-b border-brand-100 bg-brand-50/60 dark:border-brand-800 dark:bg-brand-950/60">
              <div />
              {days.map((d) => (
                <div key={d} className={cx('py-2 text-center text-xs', d === todayIso() && 'bg-crimson-50 dark:bg-crimson-900/30')}>
                  <div className="font-bold uppercase text-brand-400 dark:text-brand-300">{DAY_SHORT[parseDate(d).getDay()]}</div>
                  <div className={cx('font-display text-lg font-extrabold', d === todayIso() ? 'text-crimson-600 dark:text-crimson-400' : 'text-brand-800 dark:text-brand-50')}>{parseDate(d).getDate()}</div>
                </div>
              ))}
            </div>
            <div className="relative grid grid-cols-[52px,repeat(7,1fr)]" style={{ height: (END_H - START_H) * ROW }}>
              <div className="relative">
                {Array.from({ length: END_H - START_H }, (_, i) => <div key={i} className="absolute right-2 -translate-y-1/2 text-[10px] text-brand-400 dark:text-brand-300" style={{ top: i * ROW }}>{i === 0 ? '' : new Date(2000, 0, 1, START_H + i).toLocaleTimeString('en-US', { hour: 'numeric' })}</div>)}
              </div>
              {days.map((d) => {
                const dow = parseDate(d).getDay();
                return (
                  <div key={d} className="relative overflow-hidden border-l border-brand-100 dark:border-brand-800">
                    {Array.from({ length: END_H - START_H }, (_, i) => <div key={i} className="absolute inset-x-0 border-t border-brand-50 dark:border-brand-800/60" style={{ top: i * ROW }} />)}
                    {shaded?.availability.filter((b) => b.day === dow).map((b, i) => {
                      const sMin = Math.max(minutes(b.start), START_H * 60);
                      const eMin = Math.min(minutes(b.end), END_H * 60);
                      if (eMin <= sMin) return null;
                      return (
                        <div key={i} className="absolute inset-x-0 bg-emerald-50/70 dark:bg-emerald-950/35" title="Available for booking" style={{ top: ((sMin - START_H * 60) / 60) * ROW, height: ((eMin - sMin) / 60) * ROW }} />
                      );
                    })}
                    {sessions.filter((s) => s.start.slice(0, 10) === d).map((s) => {
                      const top = ((parseDateTime(s.start).getHours() * 60 + parseDateTime(s.start).getMinutes() - START_H * 60) / 60) * ROW;
                      const height = Math.max(24, (s.durationMin / 60) * ROW - 2);
                      if (top < 0 || top > (END_H - START_H) * ROW) return null;
                      return (
                        <button key={s.id} onClick={() => go(`/engagements/${s.engagementId}/sessions`)} title={`${label(s)} · ${s.type} · ${fmtTime(s.start)}`}
                          className={cx('absolute inset-x-1 overflow-hidden rounded-lg px-1.5 py-1 text-left text-[11px] leading-tight shadow-sm ring-1 ring-inset transition hover:z-10 hover:shadow-md',
                            s.status === 'requested' ? 'bg-amber-100 text-amber-900 ring-amber-300 dark:bg-amber-900/70 dark:text-amber-100 dark:ring-amber-700' : s.status === 'completed' || s.status === 'no-show' ? 'bg-brand-100 text-brand-700 ring-brand-200 dark:bg-brand-800 dark:text-brand-200 dark:ring-brand-700' : 'bg-brand-700 text-white ring-brand-800 dark:bg-brand-600 dark:ring-brand-500')}
                          style={{ top, height }}>
                          <div className="truncate font-bold">{label(s)}</div>
                          <div className="truncate opacity-80">{fmtTime(s.start)} · {s.type}</div>
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
          <div className="flex flex-wrap gap-4 border-t border-brand-50 px-4 py-2.5 text-[11px] text-brand-500 dark:border-brand-800 dark:text-brand-300">
            <span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-brand-700 dark:bg-brand-600" />Confirmed</span><span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-amber-200 dark:bg-amber-700" />Requested</span><span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-brand-100 dark:bg-brand-800" />Completed</span>{shaded && <span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-emerald-100 dark:bg-emerald-900" />Open availability</span>}
          </div>
        </Card>
      ) : (
        <Card>
          {agenda.length === 0 ? <Empty title="Nothing upcoming" /> : (
            <ul className="divide-y divide-brand-50 dark:divide-brand-800">
              {agenda.map((s) => (
                <li key={s.id}><button onClick={() => go(`/engagements/${s.engagementId}/sessions`)} className="flex w-full items-center gap-3 px-5 py-3 text-left hover:bg-brand-50 dark:hover:bg-brand-800/60">
                  <div className="w-24 shrink-0 text-xs text-brand-500 dark:text-brand-300"><div className="font-bold text-brand-800 dark:text-brand-50">{fmtDate(s.start, { weekday: 'short', month: 'short', day: 'numeric' })}</div>{fmtTime(s.start)}</div>
                  <div className="min-w-0 flex-1"><p className="truncate text-sm font-bold">{label(s)}</p><p className="truncate text-xs text-brand-500 dark:text-brand-300">{s.type} · {s.durationMin} min · {s.mode}{v.isAdmin ? ` · ${dir.staff(s.coachId)?.name.split(' ')[0]}` : ''}</p></div>
                  <Badge tone={s.status === 'requested' ? 'amber' : s.status === 'scheduled' ? 'green' : 'blue'}>{s.status === 'requested' ? 'Requested' : s.status === 'scheduled' ? 'Confirmed' : 'Done'}</Badge>
                </button></li>
              ))}
            </ul>
          )}
        </Card>
      )}

      <AvailabilityEditor staffList={bookableStaff} initialId={bookableStaff.some((s) => s.id === v.id) ? v.id : bookableStaff[0]?.id ?? ''} />
    </>
  );
}

type DayChoice = 'all' | 'weekdays' | `${number}`;

const MAX_AVAILABILITY_BLOCKS = 30;

function AvailabilityEditor({ staffList, initialId }: { staffList: Staff[]; initialId: string }) {
  const { mutate } = useStore();
  const [who, setWho] = React.useState(staffList.find((s) => s.id === initialId)?.id ?? staffList[0]?.id);
  const [dayChoice, setDayChoice] = React.useState<DayChoice>('2');
  const [start, setStart] = React.useState('09:00');
  const [end, setEnd] = React.useState('12:00');
  const person = staffList.find((s) => s.id === who) ?? staffList[0];
  if (!person) return null;
  const blocks = [...person.availability].sort((a, b) => a.day - b.day || a.start.localeCompare(b.start));
  const targetDays = dayChoice === 'all' ? [0, 1, 2, 3, 4, 5, 6] : dayChoice === 'weekdays' ? [1, 2, 3, 4, 5] : [Number(dayChoice)];
  const toAdd = targetDays.filter((day) => !person.availability.some((x) => x.day === day && x.start === start && x.end === end));
  const overLimit = person.availability.length + toAdd.length > MAX_AVAILABILITY_BLOCKS;
  const valid = end > start && toAdd.length > 0 && !overLimit;
  const update = (fn: (s: Staff) => void) => mutate((d) => { const t = d.staff.find((x) => x.id === person.id); if (t) fn(t); });
  const addWindows = () => update((s) => {
    if (s.role === 'admin' && s.isCoach === undefined) s.isCoach = true;
    for (const day of targetDays) {
      if (s.availability.length >= MAX_AVAILABILITY_BLOCKS) break;
      if (!s.availability.some((x) => x.day === day && x.start === start && x.end === end)) {
        s.availability.push({ day, start, end });
      }
    }
  });
  const removeWindow = (b: { day: number; start: string; end: string }) => update((s) => {
    if (s.role === 'admin' && s.isCoach === undefined) s.isCoach = true;
    const idx = s.availability.findIndex((x) => x.day === b.day && x.start === b.start && x.end === b.end);
    if (idx >= 0) s.availability.splice(idx, 1);
  });
  const clearAll = () => update((s) => {
    if (s.role === 'admin' && s.isCoach === undefined) s.isCoach = true;
    s.availability = [];
  });
  return (
    <Card data-tour="schedule-availability" className="mt-6">
      <CardHeader title="Booking availability" subtitle="Clients can only book inside these windows (minus anything already on the calendar)." icon={<Clock className="h-5 w-5" />}
        action={staffList.length > 1 && <Select className="w-auto" aria-label="Staff member" value={person.id} onChange={(e) => setWho(e.target.value)}>{staffList.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>} />
      <div className="p-5">
        {blocks.length === 0 ? <p className="mb-4 text-sm text-brand-500">No availability set — clients can't self-book with {person.name.split(' ')[0]} yet.</p> : (
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <ul className="flex flex-wrap gap-2">
              {blocks.map((b, i) => (
                <li key={i} className="inline-flex items-center gap-2 rounded-full bg-brand-50 py-1 pl-3 pr-1.5 text-sm ring-1 ring-inset ring-brand-100 dark:bg-brand-800 dark:ring-brand-700">
                  <b>{DAY_NAMES[b.day]}</b> {fmtTime(`2000-01-01T${b.start}`)}–{fmtTime(`2000-01-01T${b.end}`)}
                  <button aria-label={`Remove ${DAY_NAMES[b.day]} ${b.start}`} onClick={() => removeWindow(b)} className="rounded-full p-1 text-brand-400 hover:bg-white hover:text-crimson-600 dark:text-brand-300 dark:hover:bg-brand-900 dark:hover:text-crimson-400"><X className="h-3.5 w-3.5" /></button>
                </li>
              ))}
            </ul>
            {blocks.length > 1 && <Btn size="sm" variant="ghost" onClick={clearAll}>Clear all</Btn>}
          </div>
        )}
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Day">
            <Select value={dayChoice} onChange={(e) => setDayChoice(e.target.value as DayChoice)}>
              <option value="all">All days</option>
              <option value="weekdays">Weekdays (Mon–Fri)</option>
              {DAY_NAMES.map((d, i) => <option key={d} value={String(i)}>{d}</option>)}
            </Select>
          </Field>
          <Field label="From"><Input type="time" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
          <Field label="To"><Input type="time" value={end} onChange={(e) => setEnd(e.target.value)} /></Field>
          <Btn variant="secondary" disabled={!valid} icon={<Plus className="h-4 w-4" />} onClick={addWindows}>
            {targetDays.length > 1 ? 'Add windows' : 'Add window'}
          </Btn>
          {end <= start && <span className="pb-2 text-xs text-crimson-600">End must be after start.</span>}
          {end > start && overLimit && <span className="pb-2 text-xs text-crimson-600">At most {MAX_AVAILABILITY_BLOCKS} availability windows per coach.</span>}
          {end > start && !overLimit && toAdd.length === 0 && <span className="pb-2 text-xs text-brand-400">Already added.</span>}
        </div>
      </div>
    </Card>
  );
}

