import React from 'react';
import { Btn, Field, Input, Modal, Select } from '../components/ui';
import { useDirectory, useViewer } from '../hooks';
import { useStore } from '../store';
import { Client, Engagement, Staff } from '../types';
import { createEngagementScaffold } from '../utils/actions';
import { parseDate, toIsoDate, todayIso } from '../utils/dates';
import { uid } from '../utils/id';
import { BookingModal } from './BookingModal';

export function NewClientBooking({ groups, coaches, onClose, onDone }: {
  groups: Engagement[];
  coaches: Staff[];
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const { state } = useStore();
  const viewer = useViewer();
  const directory = useDirectory();
  const [clientId, setClientId] = React.useState('');
  const [name, setName] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [orgId, setOrgId] = React.useState('');
  const [coachId, setCoachId] = React.useState(coaches.find((coach) => coach.id === viewer.id)?.id ?? coaches[0]?.id ?? '');
  const [destination, setDestination] = React.useState('');
  const [hours, setHours] = React.useState(16);
  const [draft, setDraft] = React.useState<{ client: Client; engagement: Engagement; addClient: boolean; createEngagement: boolean }>();
  const client = directory.client(clientId);
  const organization = client?.orgId ?? orgId;
  const newClient = clientId === 'new';
  const emailUsed = [...state.clients, ...state.staff].some((person) => person.email.toLowerCase() === email.trim().toLowerCase());
  const hasClient = Boolean(client || (newClient && name.trim() && organization && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) && !emailUsed));
  const eligibleGroups = groups.filter((group) => group.orgId === organization && group.clientIds.length < 50 && !group.clientIds.includes(clientId));
  const group = eligibleGroups.find((item) => item.id === destination);
  const create = destination === 'create';
  const valid = hasClient && Boolean(group || (create && coachId && hours > 0 && hours <= 10000));

  const chooseTime = () => {
    if (!valid) return;
    const person = client ?? { id: uid('c'), name: name.trim(), email: email.trim(), orgId: organization, title: '' };
    const startDate = todayIso();
    const engagement: Engagement = group ?? {
      id: uid('e'), title: `Executive Coaching — ${person.name}`, type: 'Executive Coaching',
      orgId: organization, clientIds: [person.id], coachId, status: 'Pre-program', phase: 'Identify',
      startDate, endDate: startDate, contractedHours: hours, goals: [], checkInDay: 1,
    };
    setDraft({ client: person, engagement, addClient: !client, createEngagement: create });
  };

  if (draft) {
    return (
      <BookingModal engagement={draft.engagement} bookingFor={draft.client.name} initialType={draft.createEngagement ? 'Consultation' : undefined}
        onClose={() => setDraft(undefined)}
        onDone={() => {
          onDone(draft.createEngagement ? 'Engagement created and session booked.' : 'Client added to the group and session booked.');
          onClose();
        }}
        prepareBooking={(data, start) => {
          if (draft.addClient) data.clients.push(draft.client);
          if (draft.createEngagement) {
            const startDate = start.slice(0, 10);
            const end = parseDate(startDate);
            end.setMonth(end.getMonth() + 6);
            data.engagements.push({ ...draft.engagement, startDate, endDate: toIsoDate(end) });
            createEngagementScaffold(data, draft.engagement.id);
          } else {
            const target = data.engagements.find((item) => item.id === draft.engagement.id);
            if (target && !target.clientIds.includes(draft.client.id)) target.clientIds.push(draft.client.id);
          }
        }}
      />
    );
  }

  return (
    <Modal title="Book a new client" onClose={onClose} footer={
      <Btn variant="accent" disabled={!valid} onClick={chooseTime}>Choose a time</Btn>
    }>
      <div className="grid gap-4">
        <Field label="Client">
          <Select value={clientId} onChange={(event) => { setClientId(event.target.value); setDestination(''); }}>
            <option value="" disabled>Select a client</option>
            <option value="new">Add a new client</option>
            {[...state.clients].sort((a, b) => a.name.localeCompare(b.name)).map((person) => (
              <option key={person.id} value={person.id}>{person.name} · {directory.org(person.orgId)?.name}</option>
            ))}
          </Select>
        </Field>
        {newClient && (
          <>
            <Field label="Full name"><Input value={name} maxLength={175} onChange={(event) => setName(event.target.value)} /></Field>
            <Field label="Email" hint={emailUsed ? 'This email is already in use. Select the existing client above.' : undefined}>
              <Input type="email" value={email} maxLength={200} onChange={(event) => setEmail(event.target.value)} />
            </Field>
            <Field label="Organization" hint={!state.orgs.length ? 'An organization must be added under People first.' : undefined}>
              <Select value={orgId} onChange={(event) => { setOrgId(event.target.value); setDestination(''); }}>
                <option value="" disabled>Select an organization</option>
                {state.orgs.map((org) => <option key={org.id} value={org.id}>{org.name}</option>)}
              </Select>
            </Field>
          </>
        )}
        {hasClient && (
          <Field label="Where should this session be booked?">
            <Select value={destination} onChange={(event) => setDestination(event.target.value)}>
              <option value="" disabled>Choose an engagement option</option>
              <option value="create">Create an individual engagement</option>
              {eligibleGroups.map((item) => <option key={item.id} value={item.id}>Add to {directory.label(item)}</option>)}
            </Select>
          </Field>
        )}
        {create && (
          <>
            {viewer.isAdmin && <Field label="Coach"><Select value={coachId} onChange={(event) => setCoachId(event.target.value)}>
              {coaches.map((coach) => <option key={coach.id} value={coach.id}>{coach.name}</option>)}
            </Select></Field>}
            <Field label="Contracted hours" hint="The six-month engagement starts on the session date and includes a draft agreement.">
              <Input type="number" min="0.5" max="10000" step="0.5" value={hours || ''} onChange={(event) => setHours(Number(event.target.value))} />
            </Field>
          </>
        )}
        {group && <p className="text-sm text-brand-600 dark:text-brand-200">The client will join this group when you confirm the booking. Group members can see the session.</p>}
      </div>
    </Modal>
  );
}
