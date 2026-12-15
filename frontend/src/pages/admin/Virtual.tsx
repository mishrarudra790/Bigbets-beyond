import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { DataTable, FieldDef, FormModal, PageHead } from '../../components/admin';
import { Alert, Async, Badge, Modal } from '../../components/ui';
import StageBanner from '../../components/virtual/StageBanner';
import { StatusPill, usePoll } from '../../components/virtual/shared';
import { useAuth } from '../../context/AuthContext';
import { useFetch } from '../../hooks/useFetch';
import { api, assetUrl, errorMessage } from '../../services/api';
import type { Speaker } from '../../types';
import { dateTime } from '../../utils/format';

type Tab = 'banner' | 'stage' | 'rooms' | 'startup' | 'guests' | 'analytics';
const TABS: [Tab, string][] = [['banner', 'Main Stage Settings'], ['stage', 'Main AI Stage'], ['rooms', 'Rooms'], ['startup', 'Startup Rooms'], ['guests', 'Guests & LinkedIn'], ['analytics', 'Live analytics']];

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
  const say = (tone: 'ok' | 'bad', text: string) => { setError(tone === 'bad' ? text : ''); setNotice(tone === 'ok' ? text : ''); };
  return { act, banner, say };
}

// ---------------------------------------------------------------------------------------------
interface Banner { image: string; platform: string; linkUrl: string; linkEnabled: boolean; status: 'upcoming' | 'live' | 'completed'; bannerEnabled: boolean; playIcon: boolean; newTab: boolean; buttonText: string; published: boolean }
const PLATFORMS = [['youtube', 'YouTube Live'], ['zoom', 'Zoom'], ['riverside', 'Riverside'], ['meet', 'Google Meet'], ['teams', 'Microsoft Teams'], ['other', 'Other (https link)']];
const detect = (url: string) => {
  try {
    const h = new URL(url).hostname.replace(/^www\./, '');
    return /(^|\.)(youtube\.com|youtu\.be)$/.test(h) ? 'youtube' : /(^|\.)zoom\.us$/.test(h) ? 'zoom' : /riverside\.(fm|com)$/.test(h) ? 'riverside' : h === 'meet.google.com' ? 'meet' : /(teams\.microsoft\.com|teams\.live\.com)$/.test(h) ? 'teams' : 'other';
  } catch { return null; }
};
const MAX_MB = 5;
const KEYS = ['image', 'platform', 'linkUrl', 'linkEnabled', 'status', 'bannerEnabled', 'playIcon', 'newTab', 'buttonText', 'published'] as const;
/** Only the editable fields, so server-added ones (ids, timestamps) never count as a change. */
const editable = (b: Banner): Banner => Object.fromEntries(KEYS.map((k) => [k, b[k]])) as unknown as Banner;

function BannerSettings() {
  const { can } = useAuth();
  const saved = useFetch<Banner>('/admin/virtual/banner');
  const [draft, setDraft] = useState<Banner | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [size, setSize] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const owner = can('superadmin');
  const manager = can('manager');
  useEffect(() => { if (saved.data && !draft) setDraft(editable(saved.data)); }, [saved.data, draft]);
  useEffect(() => {
    if (!draft?.image) return setSize('');
    const i = new Image();
    i.onload = () => setSize(`${i.naturalWidth} × ${i.naturalHeight}`);
    i.src = assetUrl(draft.image);
  }, [draft?.image]);

  if (!draft) return <Async loading={saved.loading} error={saved.error} retry={saved.reload}>{null}</Async>;
  const set = (patch: Partial<Banner>) => { setDraft({ ...draft, ...patch }); setNotice(''); };
  const dirty = !saved.data || JSON.stringify(editable(draft)) !== JSON.stringify(editable(saved.data));
  const linkOk = /^https:\/\//i.test(draft.linkUrl);

  async function upload(f?: File) {
    if (!f) return;
    setError('');
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(f.type)) return setError('Use a PNG, JPG, JPEG or WebP image.');
    if (f.size > MAX_MB * 1024 * 1024) return setError(`That image is ${(f.size / 1048576).toFixed(1)} MB. The limit is ${MAX_MB} MB.`);
    setBusy(true);
    try {
      const form = new FormData();
      form.append('image', f);
      set({ image: (await api.post('/admin/virtual/banner/image', form)).data.data.url });
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); if (file.current) file.current.value = ''; }
  }
  async function save(patch: Partial<Banner> = {}, done = 'Changes saved.') {
    setBusy(true); setError(''); setNotice('');
    try {
      const next = { ...draft, ...patch } as Banner;
      const res = (await api.put('/admin/virtual/banner', next)).data.data as Banner;
      setDraft(editable(res)); await saved.reload(); setNotice(done);
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }
  const preview = { image: draft.image, status: draft.status, playIcon: draft.playIcon, newTab: draft.newTab, buttonText: draft.buttonText || 'Join Live Session', linkable: draft.linkEnabled && linkOk, link: draft.linkEnabled && linkOk ? draft.linkUrl : '' };
  const lab = 'label';

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_1.1fr]">
      <div className="space-y-6">
        {error && <Alert>{error}</Alert>}
        {notice && <Alert tone="success">{notice}</Alert>}

        <section className="glass space-y-3 p-5">
          <h2 className="text-lg font-semibold">Banner image</h2>
          <p className="text-sm text-soft">PNG, JPG, JPEG or WebP, up to {MAX_MB} MB. Recommended 1920 × 1080 pixels (16:9).{size && <> Current image: <b className="text-white">{size}</b>{size !== '1920 × 1080' && <span className="text-amber-300"> (not 1920 × 1080; it is shown whole, with bars if it is not 16:9)</span>}.</>}</p>
          <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => upload(e.target.files?.[0])} disabled={!manager} />
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-primary !min-h-[40px]" disabled={busy || !manager} onClick={() => file.current?.click()}>{draft.image ? 'Replace image' : 'Upload image'}</button>
            {draft.image && <button type="button" className="btn-ghost !min-h-[40px]" disabled={busy || !manager} onClick={() => window.confirm('Remove the banner image? Attendees will see the default message again once you save.') && set({ image: '', published: false })}>Remove image</button>}
          </div>
        </section>

        <section className="glass space-y-4 p-5">
          <h2 className="text-lg font-semibold">External live stream</h2>
          <label className="block"><span className={lab}>Streaming platform</span>
            <select className="input" value={draft.platform} onChange={(e) => set({ platform: e.target.value })} disabled={!manager}>{PLATFORMS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          <label className="block"><span className={lab}>Live streaming URL</span>
            <input className="input" type="url" inputMode="url" placeholder="https://" value={draft.linkUrl} disabled={!manager} onChange={(e) => set({ linkUrl: e.target.value.trim(), platform: detect(e.target.value.trim()) ?? draft.platform })} />
            <span className="mt-1 block text-xs text-soft">A public https:// link to YouTube Live, Zoom, Riverside, Google Meet, Microsoft Teams or similar. It opens on that platform; nothing is embedded here.</span>
            {draft.linkUrl && !linkOk && <span className="mt-1 block text-xs text-red-300">The link must start with https://</span>}</label>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-sm" disabled={!linkOk} onClick={() => window.open(draft.linkUrl, '_blank', 'noopener,noreferrer')}>Test link (opens in a new tab)</button>
          </div>
          <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-1" checked={draft.linkEnabled} disabled={!manager} onChange={(e) => set({ linkEnabled: e.target.checked })} /><span><b>Make the banner clickable.</b> Until this is on, attendees see the image only.</span></label>
          <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-1" checked={draft.newTab} disabled={!manager} onChange={(e) => set({ newTab: e.target.checked })} /><span>Open the link in a new browser tab (recommended, so attendees can return to the summit).</span></label>
        </section>

        <section className="glass space-y-4 p-5">
          <h2 className="text-lg font-semibold">Status and appearance</h2>
          <label className="block"><span className={lab}>Event status shown on the banner</span>
            <select className="input" value={draft.status} onChange={(e) => set({ status: e.target.value as Banner['status'] })} disabled={!manager}><option value="upcoming">Upcoming</option><option value="live">Live</option><option value="completed">Completed</option></select></label>
          <label className="block"><span className={lab}>Button text</span><input className="input" maxLength={40} value={draft.buttonText} disabled={!manager} onChange={(e) => set({ buttonText: e.target.value })} placeholder="Join Live Session" /></label>
          <label className="flex items-center gap-3 text-sm"><input type="checkbox" checked={draft.playIcon} disabled={!manager} onChange={(e) => set({ playIcon: e.target.checked })} />Show the play icon on the banner</label>
          <label className="flex items-center gap-3 text-sm"><input type="checkbox" checked={draft.bannerEnabled} disabled={!manager} onChange={(e) => set({ bannerEnabled: e.target.checked })} />Banner enabled</label>
        </section>

        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="btn-primary" disabled={busy || !dirty || !manager} onClick={() => save({ published: draft.published })}>{busy ? 'Working…' : 'Save Changes'}</button>
          <button type="button" className="btn-ghost" disabled={busy || !owner || dirty || (!draft.published && !draft.image)} onClick={() => save({ published: !draft.published }, draft.published ? 'Banner unpublished. Attendees see the default message.' : 'Banner published.')}>{draft.published ? 'Unpublish banner' : 'Publish banner'}</button>
          <span className="text-sm text-soft">{dirty ? 'You have unsaved changes. Save before publishing.' : draft.published ? 'Published: attendees can see it.' : 'Not published: attendees do not see it yet.'}</span>
        </div>
        {!owner && <p className="text-xs text-soft">Only the Super Admin can publish or unpublish the banner.</p>}
      </div>

      <div className="space-y-3">
        <h2 className="text-lg font-semibold">Preview <span className="text-sm font-normal text-soft">(what a confirmed attendee will see)</span></h2>
        {draft.image && draft.bannerEnabled ? <StageBanner banner={preview} signedIn preview /> : (
          <div className="flex aspect-video items-center justify-center rounded-2xl border border-white/10 bg-gradient-to-br from-purple2/15 to-electric/10 p-6 text-center text-ice">
            {draft.image ? 'The banner is disabled. Attendees see the default message.' : 'The Main AI Stage is not live yet. Stay tuned for an inspiring conversation with global AI leaders.'}
          </div>
        )}
        <ul className="space-y-1 text-sm text-soft">
          <li>{draft.published && draft.bannerEnabled && draft.image ? 'Live to attendees.' : 'Attendees currently see the default "not live yet" message.'}</li>
          <li>{!draft.image ? 'No image: the default message is shown.' : !draft.linkEnabled ? 'Image only: the banner is not clickable.' : !linkOk ? 'Add a valid https link to make it clickable.' : 'Clickable for logged-in, confirmed attendees. Visitors are asked to log in.'}</li>
        </ul>
      </div>
    </div>
  );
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

type Invitation = { state: 'sent' | 'not_configured' | 'failed' | 'no_guest' | 'no_email'; to?: string };
const inviteText = (i?: Invitation): ['ok' | 'bad', string] | null =>
  !i || i.state === 'no_guest' ? null
    : i.state === 'sent' ? ['ok', `Invitation emailed to ${i.to}.`]
    : i.state === 'no_email' ? ['bad', 'The room was saved, but this guest has no email address. Add one on the Speakers page, then use "Email guest".']
    : i.state === 'not_configured' ? ['bad', 'The room was saved, but email is not set up on the server (SMTP), so nothing was sent. Use "Copy guest link" and send it to the guest yourself.']
    : ['bad', `The room was saved, but the invitation email to ${i.to} failed. Try "Email guest" again.`];

function Rooms({ startup = false }: { startup?: boolean }) {
  const { can } = useAuth();
  const owner = can('superadmin');
  const manager = can('manager');
  const rooms = useFetch<any[]>('/admin/virtual/rooms');
  const speakers = useFetch<Speaker[]>('/speakers');
  const [editing, setEditing] = useState<any | null>(null);
  const [people, setPeople] = useState<any | null>(null);
  const [say, setSay] = useState<any | null>(null);
  const { act, banner, say: tell } = useAct(rooms.reload);
  usePoll(() => { rooms.reload(); }, 8_000);
  const mail = async (r: any) => {
    try { const m = inviteText((await api.post(`/admin/virtual/rooms/${r._id}/invite`)).data.data.invitation); if (m) tell(m[0], m[1]); await rooms.reload(); } catch (e) { tell('bad', errorMessage(e)); }
  };
  const copyLink = async (r: any) => {
    try { await navigator.clipboard.writeText((await api.get(`/admin/virtual/rooms/${r._id}/guest-link`)).data.data.link); tell('ok', `Guest link for ${r.guestId?.name ?? 'the guest'} copied. It is personal to them; share it privately.`); } catch (e) { tell('bad', errorMessage(e)); }
  };
  const run = (r: any, action: string, confirm?: string, done = '') => act(() => api.post(`/admin/virtual/rooms/${r._id}/action`, { action }), confirm, done);

  const fields: FieldDef[] = [
    { name: 'name', label: 'Room name', required: true },
    { name: 'category', label: 'Room category', type: 'select', options: startup ? [{ value: 'startup', label: 'Startup Room' }] : [{ value: 'qa', label: 'Live Expert Q&A' }, { value: 'expert', label: 'Expert & Investor Interaction' }] },
    { name: 'tableNumber', label: 'Table number', hint: 'Leave blank to generate one (Q-1, E-1, S-1...)' },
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
        {owner && <button className="btn-primary" onClick={() => setEditing({ category: startup ? 'startup' : 'qa', provider: 'jitsi', accessType: 'open', capacity: 8, chatEnabled: true, micEnabled: true, cameraEnabled: true, waitlistEnabled: false, status: 'draft' })}>{startup ? '+ Create Startup Room' : '+ Create Virtual Room'}</button>}
      </div>
      <Async loading={rooms.loading && !rooms.data} error={rooms.error} retry={rooms.reload}>
        <DataTable columns={['Room', 'Guest', 'When', 'Seats', 'Status', 'Controls']} empty={startup ? 'No startup rooms yet. Create the first one.' : 'No virtual rooms yet. Create the first one.'}
          rows={(rooms.data ?? []).filter((r) => (r.category === 'startup') === startup).map((r) => ({
            key: r._id,
            cells: [
              <span><b>{r.tableNumber}</b> {r.name}<span className="block text-xs text-soft">{r.category === 'qa' ? 'Live Expert Q&A' : r.category === 'startup' ? 'Startup Room' : 'Expert & Investor'} · {r.accessType === 'approval' ? 'approval' : 'open'} · {r.provider}</span></span>,
              r.guestId ? <span>{r.guestId.name}<span className="block text-xs text-soft">{r.guestInvitedAt ? `Emailed ${dateTime(r.guestInvitedAt)}` : 'Not emailed yet'}</span></span> : <span className="text-violet-300">None</span>,
              dateTime(r.startTime),
              <span>{r.participantCount} / {r.capacity}{r.pendingRequests > 0 && <span className="block text-xs text-amber-300">{r.pendingRequests} requests</span>}{r.waiting > 0 && <span className="block text-xs text-soft">{r.waiting} waiting</span>}</span>,
              <span className="flex flex-wrap gap-1"><StatusPill value={r.state === 'full' ? 'full' : r.status} />{r.paused && <Badge value="paused" />}</span>,
              <div className="flex flex-wrap justify-end gap-2 md:justify-start">
                <button className="btn-sm" onClick={() => setPeople(r)}>People</button>
                {manager && r.guestId && <><button className="btn-sm" onClick={() => mail(r)}>Email guest</button><button className="btn-sm" onClick={() => copyLink(r)}>Copy guest link</button></>}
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
        onSubmit={async (d) => { const res = editing._id ? await api.put(`/admin/virtual/rooms/${editing._id}`, d) : await api.post('/admin/virtual/rooms', d); setEditing(null); const m = inviteText(res.data.data.invitation); tell(m ? m[0] : 'ok', m ? m[1] : 'Room saved.'); await rooms.reload(); }} />}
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
        <DataTable columns={['Guest', 'Category', 'LinkedIn / email', 'Engagement', 'In directory']} empty="No guests yet. Add speakers first."
          rows={(guests.data ?? []).map((g) => ({
            key: g._id,
            cells: [<span>{g.name}<span className="block text-xs text-soft">{g.designation}, {g.organization}</span></span>, g.category ?? 'Speaker', <span>{g.linkedin ? 'LinkedIn added' : <span className="text-violet-300">LinkedIn missing</span>}<span className="block text-xs text-soft">{g.email ? 'Email on file' : 'No email (cannot send invitations)'}</span></span>,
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
        rows={(d?.rooms ?? []).map((r: any) => ({ key: r._id, cells: [r.name, r.category === 'qa' ? 'Q&A' : r.category === 'startup' ? 'Startup' : 'Expert & Investor', <StatusPill value={r.state} />, `${r.participants} / ${r.capacity}`, r.available] }))} />
      {d?.topGuests?.length > 0 && <>
        <h2 className="mb-3 mt-8 text-lg font-semibold">Most viewed guests</h2>
        <DataTable columns={['Guest', 'Profile views', 'LinkedIn clicks']} rows={d.topGuests.map((g: any) => ({ key: g.name, cells: [g.name, g.views, g.clicks] }))} />
      </>}
      <p className="mt-6 text-xs text-soft">These numbers come straight from the database and refresh every few seconds.</p>
    </Async>
  );
}

export default function VirtualAdmin() {
  const [tab, setTab] = useState<Tab>('banner');
  return (
    <>
      <PageHead title="Virtual Room Management" />
      <div role="tablist" aria-label="Virtual room management" className="mb-6 flex gap-2 overflow-x-auto border-b border-white/10 pb-3">
        {TABS.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} type="button" onClick={() => setTab(k)} className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition ${tab === k ? 'bg-gradient-to-r from-purple2 to-electric text-white' : 'text-soft hover:bg-white/5 hover:text-white'}`}>{label}</button>
        ))}
      </div>
      {tab === 'banner' ? <BannerSettings /> : tab === 'stage' ? <Stage /> : tab === 'rooms' ? <Rooms /> : tab === 'startup' ? <Rooms startup /> : tab === 'guests' ? <Guests /> : <Analytics />}
    </>
  );
}
