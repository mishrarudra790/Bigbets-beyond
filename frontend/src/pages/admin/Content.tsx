import { useState } from 'react';
import { DataTable, EntityForm, FieldDef, FormModal, PageHead } from '../../components/admin';
import { Alert, Async, Avatar, Modal } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useEvent } from '../../context/EventContext';
import { useFetch } from '../../hooks/useFetch';
import { api, errorMessage, get } from '../../services/api';
import type { Room, Session, Speaker, Ticket } from '../../types';
import { dateTime, day, time, eventZone, timeRange } from '../../utils/format';

type Values = Record<string, any>;

/** Shared create, edit and delete state for an admin collection. */
function useCrud(url: string, reload: () => unknown) {
  const { can } = useAuth();
  const [editing, setEditing] = useState<Values | null>(null);
  const [error, setError] = useState('');
  const save = async (data: Values) => {
    if (editing?._id) await api.put(`${url}/${editing._id}`, data);
    else await api.post(url, data);
    setEditing(null);
    await reload();
  };
  const remove = async (id: string, name: string) => {
    if (!window.confirm(`Delete "${name}"? This cannot be undone.`)) return;
    setError('');
    try {
      await api.delete(`${url}/${id}`);
      await reload();
    } catch (e) {
      setError(errorMessage(e));
    }
  };
  return { editing, setEditing, error, save, remove, writable: can('manager') };
}

const none = { value: '', label: 'None' };
const Buttons = ({ onEdit, onDelete }: { onEdit: () => void; onDelete?: () => void }) => (
  <div className="flex flex-wrap justify-end gap-2 md:justify-start">
    <button className="btn-sm" onClick={onEdit}>Edit</button>
    {onDelete && <button className="btn-sm" onClick={onDelete}>Delete</button>}
  </div>
);

// ---------- Speakers ----------
/** The private link organisers send to guests so they can create their own profile. */
function GuestLink({ onRefresh }: { onRefresh: () => unknown }) {
  const [link, setLink] = useState('');
  const [note, setNote] = useState('');
  const load = async (reset: boolean) => {
    setNote('');
    try {
      const r = reset ? await api.post('/admin/guest-link/reset') : await api.get('/admin/guest-link');
      setLink(r.data.data.link);
      if (reset) setNote('New link created. The old one no longer works.');
    } catch (e) {
      setNote(errorMessage(e));
    }
  };
  const copy = () => navigator.clipboard.writeText(link).then(() => setNote('Link copied. Send it only to invited guests.'), () => setNote('Could not copy. Select the link and copy it.'));
  return (
    <section className="glass mb-5 space-y-3 p-4">
      <h2 className="font-semibold">Guest profile link</h2>
      <p className="text-sm text-soft">Send this link to a guest. They fill in their own details, and the profile appears on the website as soon as they save it. Anyone who has the link can add a profile, so share it privately and replace it if it spreads.</p>
      {link && <input className="input" readOnly aria-label="Guest profile link" value={link} onFocus={(e) => e.target.select()} />}
      <div className="flex flex-wrap gap-2">
        {!link ? <button type="button" className="btn-primary" onClick={() => load(false)}>Show link</button> : <>
          <button type="button" className="btn-primary" onClick={copy}>Copy link</button>
          <a className="btn-ghost" href={`https://wa.me/?text=${encodeURIComponent(`Please create your guest profile for the summit: ${link}`)}`} target="_blank" rel="noopener noreferrer">Share on WhatsApp ↗</a>
          <button type="button" className="btn-ghost" onClick={() => window.confirm('Replace the link? The current one will stop working.') && load(true)}>Replace link</button>
        </>}
        <button type="button" className="btn-ghost" onClick={() => onRefresh()}>Refresh list</button>
      </div>
      {note && <p role="status" className="text-sm text-neon">{note}</p>}
    </section>
  );
}

/** The personal link that lets one guest change their own profile. */
function EditLink({ id }: { id: string }) {
  const [link, setLink] = useState('');
  const [note, setNote] = useState('');
  const load = async (replace: boolean) => {
    try {
      const r = await api.post(`/admin/guests/${id}/edit-link`, { replace });
      setLink(r.data.data.link);
      setNote(replace ? 'New link created. The old one no longer works.' : '');
    } catch (e) {
      setNote(errorMessage(e));
    }
  };
  const copy = () => navigator.clipboard.writeText(link).then(() => setNote('Link copied. Send it only to this guest.'), () => setNote('Could not copy. Select the link and copy it.'));
  return (
    <div className="mb-4 space-y-2">
      {link && <input className="input" readOnly aria-label="Guest's personal edit link" value={link} onFocus={(e) => e.target.select()} />}
      <div className="flex flex-wrap gap-2">
        {!link ? <button type="button" className="btn-sm" onClick={() => load(false)}>Get this guest's edit link</button> : <>
          <button type="button" className="btn-sm" onClick={copy}>Copy link</button>
          <button type="button" className="btn-sm" onClick={() => window.confirm('Replace this edit link? The current one will stop working.') && load(true)}>Replace link</button>
        </>}
      </div>
      {note && <p role="status" className="text-sm text-neon">{note}</p>}
    </div>
  );
}

function GuestDetails({ guest: g, writable, onClose }: { guest: Speaker; writable: boolean; onClose: () => void }) {
  const rows: [string, string | undefined][] = [
    ['Name', g.name], ['Company', g.organization], ['Designation', g.designation], ['Country', g.country], ['Profile', g.biography],
    ['Contact number', g.phone], ['WhatsApp number', g.whatsapp], ['LinkedIn', g.linkedin], ['Email', g.email],
    ['Added by', g.selfRegistered ? 'The guest, through the guest link' : 'Organisers'],
    ['Consent', g.consentAt ? `Ticked "my details are correct and may be shown on the website" on ${dateTime(g.consentAt)}` : 'Not given through the guest form'],
  ];
  return (
    <Modal title={g.name} onClose={onClose}>
      {g.image && <Avatar name={g.name} image={g.image} className="mb-4 h-24 w-24 rounded-xl" />}
      {writable && <EditLink id={g._id} />}
      <dl className="grid gap-y-3 text-sm sm:grid-cols-[9rem_1fr]">
        {rows.map(([k, v]) => <div key={k} className="contents"><dt className="text-white/45">{k}</dt><dd className="whitespace-pre-line break-words">{v || '—'}</dd></div>)}
      </dl>
    </Modal>
  );
}

export function SpeakersAdmin() {
  const speakers = useFetch<Speaker[]>('/speakers');
  const sessions = useFetch<Session[]>('/agenda');
  const [viewing, setViewing] = useState<Speaker | null>(null);
  const crud = useCrud('/speakers', () => Promise.all([speakers.reload(), sessions.reload()]));
  const fields: FieldDef[] = [
    { name: 'name', label: 'Full name', required: true },
    { name: 'designation', label: 'Designation', required: true },
    { name: 'organization', label: 'Organization', required: true },
    { name: 'country', label: 'Country', required: true },
    { name: 'image', label: 'Profile photograph', type: 'image', hint: 'JPG, PNG or WebP up to 2 MB' },
    { name: 'biography', label: 'Biography', type: 'textarea' },
    { name: 'linkedin', label: 'LinkedIn URL', type: 'url', hint: 'Shown publicly in Global Networking' },
    { name: 'email', label: 'Guest email (private)', type: 'email', hint: 'Used only to send this guest their room invitation. Never shown publicly.' },
    { name: 'phone', label: 'Contact number (private)', hint: 'With country code, e.g. +919876543210' },
    { name: 'whatsapp', label: 'WhatsApp number (private)' },
    { name: 'category', label: 'Networking category', type: 'select', options: ['Speaker', 'Investor', 'Founder', 'AI Expert'].map((v) => ({ value: v, label: v })) },
    { name: 'industry', label: 'Industry / expertise' },
    { name: 'networkPublished', label: 'Publish in the Global Networking directory', type: 'checkbox' },
    { name: 'order', label: 'Display order', type: 'number' },
    { name: 'sessionIds', label: 'Assigned sessions', type: 'multiselect', options: sessions.data?.map((s) => ({ value: s._id, label: `${time(s.startTime, eventZone())} · ${s.title}` })) },
  ];
  return (
    <>
      <PageHead title="Guests & Speakers">{crud.writable && <button className="btn-primary" onClick={() => crud.setEditing({ order: 0, category: 'Speaker', networkPublished: true })}>Add guest</button>}</PageHead>
      {crud.writable && <GuestLink onRefresh={speakers.reload} />}
      {crud.error && <div className="mb-4"><Alert>{crud.error}</Alert></div>}
      <Async loading={speakers.loading} error={speakers.error} retry={speakers.reload} empty={speakers.data ? false : undefined}>
        <DataTable
          columns={['Guest', 'Role', 'Contact (private)', 'Consent', 'Actions']}
          rows={(speakers.data ?? []).map((s) => ({
            key: s._id,
            cells: [
              <span className="flex items-center gap-3"><Avatar name={s.name} image={s.image} className="h-10 w-10 shrink-0 rounded-lg !text-sm" />{s.name}</span>,
              `${s.designation}, ${s.organization}`,
              <span className="text-xs">{s.phone || '—'}{s.whatsapp && <span className="block">WhatsApp {s.whatsapp}</span>}</span>,
              s.consentAt ? <span className="text-xs text-emerald-300">Confirmed by guest<span className="block text-soft">{dateTime(s.consentAt)}</span></span> : <span className="text-xs text-soft">Added by organisers</span>,
              <div className="flex flex-wrap justify-end gap-2 md:justify-start">
                <button type="button" className="btn-sm" onClick={() => setViewing(s)}>Details</button>
                {crud.writable && <Buttons onEdit={() => crud.setEditing({ ...s, sessionIds: s.sessionIds.map((x) => x._id) })} onDelete={() => crud.remove(s._id, s.name)} />}
              </div>,
            ],
          }))}
        />
      </Async>
      {viewing && <GuestDetails guest={viewing} writable={crud.writable} onClose={() => setViewing(null)} />}
      {crud.editing && <FormModal title={crud.editing._id ? 'Edit guest' : 'Add guest'} fields={fields} source={crud.editing} onSubmit={crud.save} onClose={() => crud.setEditing(null)} />}
    </>
  );
}

// ---------- Event & agenda ----------
export function EventAdmin() {
  const { event, reload: reloadPublic } = useEvent();
  const sessions = useFetch<Session[]>('/agenda');
  const speakers = useFetch<Speaker[]>('/speakers');
  const rooms = useFetch<Room[]>('/rooms');
  const crud = useCrud('/agenda', sessions.reload);
  const [saved, setSaved] = useState(false);

  const eventFields: FieldDef[] = [
    { name: 'name', label: 'Event name', required: true },
    { name: 'tagline', label: 'Tagline', required: true },
    { name: 'organizers', label: 'Organizers', required: true },
    { name: 'about', label: 'About', type: 'textarea', required: true, hint: 'Line breaks and blank lines show on the website exactly as you type them.' },
    { name: 'contactEmail', label: 'Public contact email', type: 'email' },
    { name: 'published', label: 'Published: show content and open registration', type: 'checkbox' },
  ];
  const sessionFields: FieldDef[] = [
    { name: 'title', label: 'Title', required: true },
    { name: 'category', label: 'Category', required: true },
    { name: 'startTime', label: 'Starts', type: 'datetime', required: true },
    { name: 'endTime', label: 'Ends', type: 'datetime', required: true },
    { name: 'speakerId', label: 'Speaker', type: 'select', options: [none, ...(speakers.data ?? []).map((s) => ({ value: s._id, label: s.name }))] },
    { name: 'roomId', label: 'Room', type: 'select', options: [{ value: '', label: 'Main stage' }, ...(rooms.data ?? []).map((r) => ({ value: r._id, label: r.name }))] },
    { name: 'description', label: 'Description', type: 'textarea' },
  ];

  return (
    <>
      <PageHead title="Event & Agenda">{crud.writable && <button className="btn-primary" onClick={() => crud.setEditing({ category: 'Keynote', startTime: event?.startTime, endTime: event?.endTime })}>Add session</button>}</PageHead>
      {crud.error && <div className="mb-4"><Alert>{crud.error}</Alert></div>}
      <div className="grid gap-6 xl:grid-cols-[22rem_1fr]">
        <section className="glass h-fit p-5">
          <h2 className="mb-4 font-semibold">Event details {event && <span className={`ml-2 text-xs ${event.published ? 'text-emerald-300' : 'text-violet-300'}`}>{event.published ? 'Published' : 'Draft'}</span>}</h2>
          <p className="mb-4 text-sm text-soft">{event && `${dateTime(event.startTime)}. `}Date, time and time zone are set by the Super Admin under Event Date &amp; Time.</p>
          {event && crud.writable && (
            <EntityForm fields={eventFields} source={event} submitLabel="Save event"
              onSubmit={async (data) => { setSaved(false); await api.put('/event', data); await reloadPublic(); await Promise.all([sessions.reload(), speakers.reload(), rooms.reload()]); setSaved(true); }} />
          )}
          {saved && <div className="mt-3"><Alert tone="success">Event saved.</Alert></div>}
        </section>
        <section>
          <Async loading={sessions.loading} error={sessions.error} retry={sessions.reload} empty={sessions.data ? false : undefined}>
            <DataTable
              columns={['When (event time)', 'Session', 'Speaker', 'Room', 'Actions']}
              rows={(sessions.data ?? []).map((s) => ({
                key: s._id,
                cells: [
                  <span>{timeRange(s.startTime, s.endTime, eventZone())}<span className="block text-xs text-white/45">{day(s.startTime, eventZone())}</span></span>,
                  <span>{s.title}<span className="block text-xs text-white/45">{s.category}</span></span>,
                  s.speakerId?.name ?? '—',
                  s.roomId?.name ?? 'Main stage',
                  crud.writable ? <Buttons onEdit={() => crud.setEditing({ ...s, speakerId: s.speakerId?._id ?? '', roomId: s.roomId?._id ?? '' })} onDelete={() => crud.remove(s._id, s.title)} /> : null,
                ],
              }))}
              empty="No sessions yet."
            />
          </Async>
        </section>
      </div>
      {crud.editing && <FormModal title={crud.editing._id ? 'Edit session' : 'Create session'} fields={sessionFields} source={crud.editing} onSubmit={crud.save} onClose={() => crud.setEditing(null)} />}
    </>
  );
}

// ---------- Rooms ----------
interface Participant { _id: string; registrationId: string; fullName: string; email: string; country: string }

export function TicketsAdmin() {
  const tickets = useFetch<Ticket[]>('/tickets');
  const crud = useCrud('/tickets', tickets.reload);
  const fields: FieldDef[] = [
    { name: 'name', label: 'Category name', required: true },
    { name: 'price', label: 'Price in INR (0 = free; charged only while Paid registration is on)', type: 'number', min: 0 },
    { name: 'capacity', label: 'Seat limit', type: 'number', min: 0, required: true },
    { name: 'bookingDeadline', label: 'Booking deadline', type: 'datetime', required: true },
    { name: 'benefits', label: 'Benefits (one per line)', type: 'lines' },
    { name: 'order', label: 'Display order', type: 'number' },
    { name: 'enabled', label: 'Enabled (on sale)', type: 'checkbox' },
  ];
  const blank = async () => {
    const event = await get<{ startTime: string }>('/event');
    crud.setEditing({ capacity: 100, bookingDeadline: event.startTime, enabled: true, order: tickets.data?.length ?? 0 });
  };
  return (
    <>
      <PageHead title="Tickets">{crud.writable && <button className="btn-primary" onClick={blank}>Create ticket</button>}</PageHead>
      {crud.error && <div className="mb-4"><Alert>{crud.error}</Alert></div>}
      <Async loading={tickets.loading} error={tickets.error} retry={tickets.reload} empty={tickets.data ? false : undefined}>
        <DataTable
          columns={['Ticket', 'Seats left', 'Deadline', 'State', 'Actions']}
          rows={(tickets.data ?? []).filter((t) => !t.tier).map((t) => ({
            key: t._id,
            cells: [
              t.name,
              `${t.available} / ${t.capacity}`,
              dateTime(t.bookingDeadline),
              t.enabled ? 'On sale' : <span className="text-white/45">Disabled</span>,
              crud.writable ? <Buttons onEdit={() => crud.setEditing(t)} onDelete={() => crud.remove(t._id, t.name)} /> : null,
            ],
          }))}
        />
      </Async>
      {crud.editing && <FormModal title={crud.editing._id ? 'Edit ticket' : 'Create ticket'} fields={fields} source={crud.editing} onSubmit={crud.save} onClose={() => crud.setEditing(null)} />}
    </>
  );
}
