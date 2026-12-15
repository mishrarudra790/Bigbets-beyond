import { useState } from 'react';
import { Link } from 'react-router-dom';
import { DataTable, FieldDef, FormModal, PageHead } from '../../components/admin';
import { Alert, Async, Badge, Modal } from '../../components/ui';
import { StatusPill, usePoll } from '../../components/virtual/shared';
import { useAuth } from '../../context/AuthContext';
import { useFetch } from '../../hooks/useFetch';
import { api, errorMessage } from '../../services/api';
import type { Speaker } from '../../types';
import { dateTime } from '../../utils/format';

type Tab = 'stage' | 'rooms' | 'guests' | 'analytics';
const TABS: [Tab, string][] = [['stage', 'Main AI Stage'], ['rooms', 'Rooms'], ['guests', 'Guests & LinkedIn'], ['analytics', 'Live analytics']];

const guestOptions = (list?: Speaker[] | null) => [{ value: '', label: 'Not assigned' }, ...(list ?? []).map((s) => ({ value: s._id, label: `${s.name} (${s.organization})` }))];

/** Runs an organiser action, asking first when it is destructive, and reports the outcome. */
function useAct(reload: () => unknown) {
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const act = async (fn: () => Promise<unknown>, confirm?: string, done = '') => {
    if (confirm && !window.confirm(confirm)) return;
    setError(''); setNotice('');
    try { await fn(); if (done) setNotice(done); await reload(); } catch (e) { setError(errorMessage(e)); }
  };
  const banner = <>{error && <div className="mb-4"><Alert>{error}</Alert></div>}{notice && <div className="mb-4"><Alert tone="success">{notice}</Alert></div>}</>;
  return { act, banner };
}

// ---------------------------------------------------------------------------------------------
function Stage() {
  const { can } = useAuth();
  const writable = can('manager');
  const sessions = useFetch<any[]>('/admin/virtual/stage');
  const questions = useFetch<any[]>('/admin/virtual/questions');
  const notes = useFetch<any[]>('/admin/virtual/announcements');
  const speakers = useFetch<Speaker[]>('/speakers');
  const rooms = useFetch<any[]>('/admin/virtual/rooms');
  const [editing, setEditing] = useState<any | null>(null);
  const [note, setNote] = useState<any | null>(null);
  const reload = () => Promise.all([sessions.reload(), questions.reload(), notes.reload()]);
  const { act, banner } = useAct(reload);
  usePoll(() => { questions.reload(); }, 10_000);

  const fields: FieldDef[] = [
    { name: 'title', label: 'Session title', required: true },
    { name: 'description', label: 'Description', type: 'textarea' },
    { name: 'speakerId', label: 'Speaker', type: 'select', options: guestOptions(speakers.data) },
    { name: 'moderatorName', label: 'Moderator name' },
    { name: 'startTime', label: 'Starts (IST)', type: 'datetime', required: true },
    { name: 'endTime', label: 'Ends (IST)', type: 'datetime', required: true },
    { name: 'streamUrl', label: 'Live stream or meeting URL', type: 'url', hint: 'An embeddable https address (YouTube Live, Vimeo, Jitsi...). Only confirmed attendees receive it.' },
    { name: 'recordingUrl', label: 'Recording URL', type: 'url' },
    { name: 'recordingPublished', label: 'Publish the recording to attendees', type: 'checkbox' },
  ];
  const noteFields: FieldDef[] = [
    { name: 'text', label: 'Announcement', type: 'textarea', required: true },
    { name: 'scope', label: 'Show on', type: 'select', options: [{ value: 'all', label: 'Main stage and every room' }, { value: 'stage', label: 'Main stage only' }, { value: 'room', label: 'One room' }] },
    { name: 'roomId', label: 'Room (when "One room")', type: 'select', options: [{ value: '', label: 'None' }, ...(rooms.data ?? []).map((r) => ({ value: r._id, label: `${r.tableNumber} ${r.name}` }))] },
  ];

  return (
    <div className="space-y-8">
      {banner}
      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold">Main stage sessions</h2>{writable && <button className="btn-primary" onClick={() => setEditing({ recordingPublished: false })}>Add session</button>}</div>
        <Async loading={sessions.loading && !sessions.data} error={sessions.error} retry={sessions.reload}>
          <DataTable columns={['Session', 'Speaker', 'When', 'Status', 'Actions']} empty="No main stage sessions yet."
            rows={(sessions.data ?? []).map((s) => ({
              key: s._id,
              cells: [s.title, s.speakerId?.name ?? 'None', dateTime(s.startTime), <StatusPill value={s.status} />,
                writable ? (
                  <div className="flex flex-wrap justify-end gap-2 md:justify-start">
                    {s.status === 'upcoming' && <button className="btn-sm" onClick={() => act(() => api.post(`/admin/virtual/stage/${s._id}/action`, { action: 'start' }), '', 'Session is live.')}>Go live</button>}
                    {s.status === 'live' && <button className="btn-sm" onClick={() => act(() => api.post(`/admin/virtual/stage/${s._id}/action`, { action: 'end' }), 'End this live session for every viewer?', 'Session ended.')}>End</button>}
                    <button className="btn-sm" onClick={() => setEditing(s)}>Edit</button>
                    <button className="btn-sm" onClick={() => act(() => api.delete(`/admin/virtual/stage/${s._id}`), `Delete "${s.title}"? This cannot be undone.`)}>Delete</button>
                  </div>
                ) : null],
            }))} />
        </Async>
      </section>

      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold">Audience questions</h2></div>
        <DataTable columns={['From', 'Question', 'Asked', 'Actions']} empty="No questions yet."
          rows={(questions.data ?? []).map((q) => ({
            key: q._id,
            cells: [q.name, <span className="whitespace-pre-line">{q.text}</span>, dateTime(q.createdAt),
              <div className="flex flex-wrap gap-2">{q.status !== 'answered' && <button className="btn-sm" onClick={() => act(() => api.patch(`/admin/virtual/questions/${q._id}`, { status: 'answered' }))}>Mark answered</button>}<button className="btn-sm" onClick={() => act(() => api.patch(`/admin/virtual/questions/${q._id}`, { status: 'hidden' }))}>Hide</button></div>],
          }))} />
      </section>

      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold">Announcements</h2>{writable && <button className="btn-primary" onClick={() => setNote({ scope: 'all' })}>New announcement</button>}</div>
        <DataTable columns={['Message', 'Shown on', 'Posted', 'Actions']} empty="No announcements yet."
          rows={(notes.data ?? []).map((n) => ({ key: n._id, cells: [n.text, n.scope, dateTime(n.createdAt), writable ? <button className="btn-sm" onClick={() => act(() => api.delete(`/admin/virtual/announcements/${n._id}`), 'Remove this announcement?')}>Remove</button> : null] }))} />
      </section>

      {editing && <FormModal title={editing._id ? 'Edit session' : 'Add session'} fields={fields} source={{ ...editing, speakerId: editing.speakerId?._id ?? editing.speakerId ?? '' }} onClose={() => setEditing(null)}
        onSubmit={async (d) => { if (editing._id) await api.put(`/admin/virtual/stage/${editing._id}`, d); else await api.post('/admin/virtual/stage', d); setEditing(null); await reload(); }} />}
      {note && <FormModal title="New announcement" fields={noteFields} source={note} onClose={() => setNote(null)} onSubmit={async (d) => { await api.post('/admin/virtual/announcements', d); setNote(null); await reload(); }} />}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
function People({ room, onClose }: { room: any; onClose: () => void }) {
  const { can } = useAuth();
  const data = useFetch<{ participants: any[]; requests: any[] }>(`/admin/virtual/rooms/${room._id}/people`);
  const { act, banner } = useAct(data.reload);
  usePoll(() => { data.reload(); }, 5_000);
  return (
    <Modal title={`${room.tableNumber} · ${room.name}`} onClose={onClose}>
      {banner}
      <h3 className="mb-2 text-sm font-semibold uppercase tracking-wider text-soft">Inside now ({data.data?.participants.length ?? 0} of {room.capacity})</h3>
      <ul className="mb-5 space-y-2 text-sm">
        {data.data?.participants.map((p) => (
          <li key={p._id} className="flex items-center justify-between gap-2"><span>{p.name}{p.handRaised && <span className="ml-2 text-amber-300">hand raised</span>}</span>
            {can('manager') && <button className="btn-sm" onClick={() => act(() => api.delete(`/admin/virtual/rooms/${room._id}/participants/${p._id}`), `Remove ${p.name} from this room? They will not be able to rejoin.`)}>Remove</button>}</li>
        ))}
        {data.data && !data.data.participants.length && <li className="text-soft">Nobody is inside.</li>}
      </ul>
      <h3 className="mb-2 text-sm font-semibold uppercase tracking-wider text-soft">Requests to join</h3>
      <ul className="space-y-2 text-sm">
        {data.data?.requests.map((r) => (
          <li key={r._id} className="flex items-center justify-between gap-2"><span>{r.name}{r.kind === 'waitlist' && <span className="ml-2 text-soft">(waiting list)</span>}</span>
            {r.kind === 'approval' && can('manager') && <span className="flex gap-2"><button className="btn-sm" onClick={() => act(() => api.post(`/admin/virtual/rooms/${room._id}/requests/${r._id}`, { decision: 'approved' }))}>Approve</button><button className="btn-sm" onClick={() => act(() => api.post(`/admin/virtual/rooms/${room._id}/requests/${r._id}`, { decision: 'rejected' }), `Reject ${r.name}?`)}>Reject</button></span>}</li>
        ))}
        {data.data && !data.data.requests.length && <li className="text-soft">No pending requests.</li>}
      </ul>
    </Modal>
  );
}

function Rooms() {
  const { can } = useAuth();
  const owner = can('superadmin');
  const manager = can('manager');
  const rooms = useFetch<any[]>('/admin/virtual/rooms');
  const speakers = useFetch<Speaker[]>('/speakers');
  const [editing, setEditing] = useState<any | null>(null);
  const [people, setPeople] = useState<any | null>(null);
  const [say, setSay] = useState<any | null>(null);
  const { act, banner } = useAct(rooms.reload);
  usePoll(() => { rooms.reload(); }, 8_000);
  const run = (r: any, action: string, confirm?: string, done = '') => act(() => api.post(`/admin/virtual/rooms/${r._id}/action`, { action }), confirm, done);

  const fields: FieldDef[] = [
    { name: 'name', label: 'Room name', required: true },
    { name: 'category', label: 'Room category', type: 'select', options: [{ value: 'qa', label: 'Live Expert Q&A' }, { value: 'expert', label: 'Expert & Investor Interaction' }] },
    { name: 'tableNumber', label: 'Table number', hint: 'Leave blank to generate one (Q-1, E-1...)' },
    { name: 'topic', label: 'Discussion topic' },
    { name: 'description', label: 'Room description', type: 'textarea' },
    { name: 'guestId', label: 'Assigned guest or expert', type: 'select', options: guestOptions(speakers.data) },
    { name: 'moderatorName', label: 'Moderator' },
    { name: 'startTime', label: 'Starts (IST)', type: 'datetime', required: true },
    { name: 'endTime', label: 'Ends (IST)', type: 'datetime', required: true },
    { name: 'capacity', label: 'Maximum participants', type: 'number', min: 1, max: 1000, required: true },
    { name: 'provider', label: 'Meeting provider', type: 'select', options: [{ value: 'jitsi', label: 'Jitsi (embedded, needs JITSI_DOMAIN on the server)' }, { value: 'external', label: 'External link (Zoom, Meet, Teams...)' }] },
    { name: 'meetingUrl', label: 'External meeting link', type: 'url', hint: 'Required for an external provider. Only people inside the room receive it.' },
    { name: 'accessType', label: 'Access', type: 'select', options: [{ value: 'open', label: 'Registered attendees' }, { value: 'approval', label: 'Approval required' }] },
    { name: 'chatEnabled', label: 'Room chat', type: 'checkbox' },
    { name: 'micEnabled', label: 'Attendees may use their microphone', type: 'checkbox' },
    { name: 'cameraEnabled', label: 'Attendees may use their camera', type: 'checkbox' },
    { name: 'waitlistEnabled', label: 'Waiting list when full', type: 'checkbox' },
    ...(editing && !editing._id ? [{ name: 'status', label: 'Save as', type: 'select' as const, options: [{ value: 'draft', label: 'Draft (hidden from attendees)' }, { value: 'upcoming', label: 'Published' }] }] : []),
  ];

  return (
    <>
      {banner}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-soft">Changes appear for attendees within a few seconds. Creating, editing, publishing and deleting rooms is for the Super Admin.</p>
        {owner && <button className="btn-primary" onClick={() => setEditing({ category: 'qa', provider: 'jitsi', accessType: 'open', capacity: 8, chatEnabled: true, micEnabled: true, cameraEnabled: true, waitlistEnabled: false, status: 'draft' })}>+ Create Virtual Room</button>}
      </div>
      <Async loading={rooms.loading && !rooms.data} error={rooms.error} retry={rooms.reload}>
        <DataTable columns={['Room', 'Guest', 'When', 'Seats', 'Status', 'Controls']} empty="No virtual rooms yet. Create the first one."
          rows={(rooms.data ?? []).map((r) => ({
            key: r._id,
            cells: [
              <span><b>{r.tableNumber}</b> {r.name}<span className="block text-xs text-soft">{r.category === 'qa' ? 'Live Expert Q&A' : 'Expert & Investor'} · {r.accessType === 'approval' ? 'approval' : 'open'} · {r.provider}</span></span>,
              r.guestId?.name ?? <span className="text-violet-300">None</span>,
              dateTime(r.startTime),
              <span>{r.participantCount} / {r.capacity}{r.pendingRequests > 0 && <span className="block text-xs text-amber-300">{r.pendingRequests} requests</span>}{r.waiting > 0 && <span className="block text-xs text-soft">{r.waiting} waiting</span>}</span>,
              <span className="flex flex-wrap gap-1"><StatusPill value={r.state === 'full' ? 'full' : r.status} />{r.paused && <Badge value="paused" />}</span>,
              <div className="flex flex-wrap justify-end gap-2 md:justify-start">
                <button className="btn-sm" onClick={() => setPeople(r)}>People</button>
                {manager && r.status !== 'draft' && r.status !== 'closed' && r.status !== 'completed' && <>
                  {r.status === 'upcoming' && <button className="btn-sm" onClick={() => run(r, 'open')}>Open</button>}
                  {r.status !== 'live' && <button className="btn-sm" onClick={() => run(r, 'start')}>Start</button>}
                  <button className="btn-sm" onClick={() => run(r, r.paused ? 'resume' : 'pause')}>{r.paused ? 'Resume admissions' : 'Pause admissions'}</button>
                  <button className="btn-sm" onClick={() => setSay(r)}>Announce</button>
                  <button className="btn-sm" onClick={() => run(r, 'close', `Close "${r.name}"? Everyone inside will be removed.`)}>Close</button>
                  <button className="btn-sm" onClick={() => run(r, 'complete', `Mark "${r.name}" completed? Everyone inside will be removed.`)}>Complete</button>
                </>}
                {owner && r.status === 'draft' && <button className="btn-sm" onClick={() => run(r, 'publish', '', 'Room published.')}>Publish</button>}
                {owner && r.status === 'upcoming' && <button className="btn-sm" onClick={() => run(r, 'unpublish', 'Unpublish this room? It will disappear for attendees.')}>Unpublish</button>}
                {owner && <>
                  <button className="btn-sm" onClick={() => setEditing({ ...r, guestId: r.guestId?._id ?? '' })}>Edit</button>
                  <button className="btn-sm" onClick={() => { const c = window.prompt(`New capacity for "${r.name}" (${r.participantCount} inside)`, String(r.capacity)); if (c) act(() => api.patch(`/admin/virtual/rooms/${r._id}/capacity`, { capacity: Number(c) }), '', 'Capacity updated.'); }}>Capacity</button>
                  <button className="btn-sm" onClick={() => act(() => api.post(`/admin/virtual/rooms/${r._id}/duplicate`), '', 'Copy created as a draft.')}>Duplicate</button>
                  <button className="btn-sm" onClick={() => act(() => api.delete(`/admin/virtual/rooms/${r._id}`), `Delete "${r.name}" and its chat history? This cannot be undone.`)}>Delete</button>
                </>}
              </div>,
            ],
          }))} />
      </Async>
      {editing && <FormModal title={editing._id ? 'Edit virtual room' : 'Create virtual room'} fields={fields} source={editing} onClose={() => setEditing(null)}
        onSubmit={async (d) => { if (editing._id) await api.put(`/admin/virtual/rooms/${editing._id}`, d); else await api.post('/admin/virtual/rooms', d); setEditing(null); await rooms.reload(); }} />}
      {people && <People room={people} onClose={() => setPeople(null)} />}
      {say && <FormModal title={`Announce in ${say.name}`} fields={[{ name: 'text', label: 'Announcement', type: 'textarea', required: true }]} source={{}} onClose={() => setSay(null)}
        onSubmit={async (d) => { await api.post('/admin/virtual/announcements', { text: d.text, scope: 'room', roomId: say._id }); setSay(null); }} />}
    </>
  );
}

// ---------------------------------------------------------------------------------------------
function Guests() {
  const { can } = useAuth();
  const guests = useFetch<Speaker[]>('/speakers');
  const analytics = useFetch<any>('/admin/virtual/analytics');
  const { act, banner } = useAct(guests.reload);
  const stat = (id: string) => (analytics.data?.topGuests ?? []).find((g: any) => g.name === guests.data?.find((s) => s._id === id)?.name);
  return (
    <>
      {banner}
      <p className="mb-4 text-sm text-soft">Guests are the same people as your <Link className="text-neon underline" to="/admin/dashboard/speakers">Speakers</Link>. Add or edit a guest there (photograph, biography, LinkedIn, category); publish or hide their networking card here. Assign them to rooms from the room form.</p>
      <Async loading={guests.loading && !guests.data} error={guests.error} retry={guests.reload}>
        <DataTable columns={['Guest', 'Category', 'LinkedIn', 'Engagement', 'In directory']} empty="No guests yet. Add speakers first."
          rows={(guests.data ?? []).map((g) => ({
            key: g._id,
            cells: [<span>{g.name}<span className="block text-xs text-soft">{g.designation}, {g.organization}</span></span>, g.category ?? 'Speaker', g.linkedin ? 'Added' : <span className="text-violet-300">Missing</span>,
              stat(g._id) ? `${stat(g._id).views} views · ${stat(g._id).clicks} clicks` : 'None yet',
              can('manager') ? <button className="btn-sm" onClick={() => act(() => api.put(`/speakers/${g._id}`, { name: g.name, designation: g.designation, organization: g.organization, country: g.country, image: g.image, biography: g.biography, linkedin: g.linkedin, category: g.category ?? 'Speaker', industry: g.industry ?? '', order: g.order, networkPublished: !(g.networkPublished ?? true), sessionIds: g.sessionIds.map((s: any) => s._id) }))}>{(g.networkPublished ?? true) ? 'Published. Hide' : 'Hidden. Publish'}</button> : null],
          }))} />
      </Async>
    </>
  );
}

function Analytics() {
  const data = useFetch<any>('/admin/virtual/analytics');
  usePoll(() => { data.reload(); }, 8_000);
  const d = data.data;
  const tiles: [string, number | undefined][] = [
    ['Registered attendees', d?.registered], ['Main stage viewers now', d?.stageViewers], ['Peak on the stage', d?.stagePeak], ['In small rooms now', d?.participantsInRooms],
    ['Active rooms', d?.activeRooms], ['Completed rooms', d?.completedRooms], ['Pending join requests', d?.pendingRequests], ['Peak concurrent', d?.peakConcurrent],
    ['Guest profile views', d?.profileViews], ['LinkedIn clicks', d?.linkedinClicks],
  ];
  return (
    <Async loading={data.loading && !data.data} error={data.error} retry={data.reload}>
      <ul className="mb-8 grid grid-cols-2 gap-3 md:grid-cols-5">
        {tiles.map(([k, v]) => <li key={k} className="glass p-4"><p className="font-display text-3xl font-semibold text-neon">{v ?? 0}</p><p className="mt-1 text-xs text-soft">{k}</p></li>)}
      </ul>
      <h2 className="mb-3 text-lg font-semibold">Rooms</h2>
      <DataTable columns={['Room', 'Type', 'Status', 'Participants', 'Seats left']} empty="No rooms are published yet."
        rows={(d?.rooms ?? []).map((r: any) => ({ key: r._id, cells: [r.name, r.category === 'qa' ? 'Q&A' : 'Expert & Investor', <StatusPill value={r.state} />, `${r.participants} / ${r.capacity}`, r.available] }))} />
      {d?.topGuests?.length > 0 && <>
        <h2 className="mb-3 mt-8 text-lg font-semibold">Most viewed guests</h2>
        <DataTable columns={['Guest', 'Profile views', 'LinkedIn clicks']} rows={d.topGuests.map((g: any) => ({ key: g.name, cells: [g.name, g.views, g.clicks] }))} />
      </>}
      <p className="mt-6 text-xs text-soft">These numbers come straight from the database and refresh every few seconds.</p>
    </Async>
  );
}

export default function VirtualAdmin() {
  const [tab, setTab] = useState<Tab>('rooms');
  return (
    <>
      <PageHead title="Virtual Room Management" />
      <div role="tablist" aria-label="Virtual room management" className="mb-6 flex gap-2 overflow-x-auto border-b border-white/10 pb-3">
        {TABS.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} type="button" onClick={() => setTab(k)} className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition ${tab === k ? 'bg-gradient-to-r from-purple2 to-electric text-white' : 'text-soft hover:bg-white/5 hover:text-white'}`}>{label}</button>
        ))}
      </div>
      {tab === 'stage' ? <Stage /> : tab === 'rooms' ? <Rooms /> : tab === 'guests' ? <Guests /> : <Analytics />}
    </>
  );
}
