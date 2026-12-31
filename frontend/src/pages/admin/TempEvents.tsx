import { FormEvent, ReactNode, useEffect, useState } from 'react';
import GuestPhoto from './GuestPhoto';
import { Link, useNavigate, useParams, useLocation } from 'react-router-dom';
import { DataTable, PageHead } from '../../components/admin';
import { Alert, Badge, Field, Spinner } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useFetch } from '../../hooks/useFetch';
import { api, errorMessage, assetUrl } from '../../services/api';
import { allZones, fromZoneInput, IST, toZoneInput } from '../../utils/format';
import { ImageField, PARTS, PartToggles, preview, Visibility } from './eventModeShared';

const FEATURES: [string, string][] = [['stage', 'Main Stage'], ['qa', 'Live Expert Q&A'], ['experts', 'Expert and Investor Interaction'], ['startups', 'Startup Exhibition'], ['networking', 'Global Networking']];
const FIELDS: [string, string][] = [['category', 'I am a… (choices below)'], ['mobile', 'Mobile number'], ['country', 'Country'], ['organization', 'Organization'], ['designation', 'Designation']];
const blankFeature = { title: '', text: '', buttonText: '', url: '' };
type Values = Record<string, any>;
const ON = new Set(['homepage', 'hero', 'speakers', 'agenda', 'registration', 'ticketing', 'ticker', 'countdown', 'nav']);
const NEW: Values = {
  name: '', title: '', subtitle: '', description: '', organizer: 'ABTalksOnAI', audience: '', startTime: '', endTime: '', timeZone: IST, format: 'virtual', platform: '', venue: '', formatNote: '', banner: '', thumbnail: '', agendaPdf: '', screenImage: '',
  speakers: [], agenda: [], sponsors: [], ticker: [], features: {}, fields: Object.fromEntries(FIELDS.map(([k]) => [k, k === 'category' ? 'hidden' : 'optional'])), categories: [], questions: [],
  registrationOpensAt: null, registrationClosesAt: null, capacity: 0, meetingUrl: '', meetingAccess: 'registered', joinOpensMinutes: 30, ctaText: 'Register now', ctaUrl: '',
  visibility: Object.fromEntries(PARTS.map(([k]) => [k, ON.has(k)])),
};
const KEYS = Object.keys(NEW);
const HOME = '/admin/dashboard/event-mode';

export function TempEventEditor() {
  const { id = 'new' } = useParams();
  return id === 'new' ? <Guard><EventForm source={NEW} /></Guard> : <Guard><Existing id={id} /></Guard>;
}
function Guard({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  return user && user.role !== 'superadmin' ? <Alert>Only the Super Admin can manage temporary events.</Alert> : <>{children}</>;
}
function Existing({ id }: { id: string }) {
  const { data, error, reload } = useFetch<Values>(`/admin/temp-events/${id}`);
  if (!data) return error ? <Alert>{error}</Alert> : <Spinner />;
  return <EventForm source={data} onSaved={reload} />;
}

const Group = ({ title, text, children }: { title: string; text?: string; children: ReactNode }) => (
  <fieldset id={title.toLowerCase().replace(/[^a-z]+/g, '-').replace(/-$/, '')} className="glass mb-5 min-w-0 scroll-mt-20 p-5 lg:scroll-mt-4"><legend className="sr-only">{title}</legend><h2 className="font-semibold">{title}</h2>{text && <p className="mt-1 max-w-3xl text-sm text-soft">{text}</p>}<div className="mt-4 space-y-4">{children}</div></fieldset>
);

/** A list whose entries can be added, removed and moved. */
function Rows({ items, onChange, blank, name, children }: { items: Values[]; onChange: (v: Values[]) => void; blank: () => Values; name: string; children: (item: Values, set: (k: string, v: unknown) => void) => ReactNode }) {
  const move = (i: number, by: number) => { const next = [...items]; [next[i], next[i + by]] = [next[i + by], next[i]]; onChange(next); };
  return (
    <div className="space-y-4">
      {items.map((item, i) => (
        <div key={i} role="group" aria-label={`${name} ${i + 1}`} className="rounded-xl border border-line/70 p-4">
          <div className="grid gap-3 sm:grid-cols-2">{children(item, (k, v) => onChange(items.map((x, n) => (n === i ? { ...x, [k]: v } : x))))}</div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="btn-sm" disabled={!i} onClick={() => move(i, -1)}>Move up</button>
            <button type="button" className="btn-sm" disabled={i === items.length - 1} onClick={() => move(i, 1)}>Move down</button>
            <button type="button" className="btn-sm" onClick={() => onChange(items.filter((_, n) => n !== i))}>Remove</button>
          </div>
        </div>
      ))}
      <button type="button" className="btn-ghost" onClick={() => onChange([...items, blank()])}>Add {name.toLowerCase()}</button>
    </div>
  );
}

function EventForm({ source, onSaved }: { source: Values; onSaved?: () => Promise<unknown> }) {
  const navigate = useNavigate();
  const [v, setV] = useState<Values>(() => {
    const base = Object.fromEntries(KEYS.map((k) => [k, source[k] ?? NEW[k]]));
    const zone = base.timeZone;
    return {
      ...base, startTime: toZoneInput(base.startTime, zone), endTime: toZoneInput(base.endTime, zone), registrationOpensAt: toZoneInput(base.registrationOpensAt ?? '', zone), registrationClosesAt: toZoneInput(base.registrationClosesAt ?? '', zone),
      agenda: base.agenda.map((a: Values) => ({ ...a, startTime: toZoneInput(a.startTime, zone), endTime: toZoneInput(a.endTime, zone) })),
      features: Object.fromEntries(FEATURES.map(([k]) => [k, { ...blankFeature, ...base.features[k] }])), categories: base.categories.join('\n'),
      questions: base.questions.map((q: Values) => ({ ...q, options: (q.options ?? []).join('\n') })),
    };
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  // The menu links to a part of this form, which is there only once the event has loaded.
  const { hash } = useLocation();
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
    else window.scrollTo(0, 0);
  }, [hash]);
  const set = (k: string, x: unknown) => { setSaved(false); setV((o) => ({ ...o, [k]: x })); };
  const zoneList = allZones();
  async function uploadPdf(file?: File) {
    if (!file) return;
    setError('');
    const body = new FormData();
    body.append('file', file);
    try { set('agendaPdf', (await api.post('/admin/event-mode/pdf', body)).data.data.url); }
    catch (err) { setError(errorMessage(err)); }
  }
  const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);
  // Plain functions, not components: the box being typed in must stay the same element.
  const box = (k: string, label: string, props: Values = {}, hint?: string) => <Field key={k} label={label} hint={hint}><input className="input" value={v[k]} onChange={(e) => set(k, e.target.value)} {...props} /></Field>;
  const area = (k: string, label: string, max: number, rows = 3, hint?: string) => <Field key={k} label={label} hint={hint}><textarea className="input" rows={rows} maxLength={max} value={v[k]} onChange={(e) => set(k, e.target.value)} /></Field>;
  const cell = (item: Values, change: (k: string, x: unknown) => void, k: string, label: string, props: Values = {}) => <Field key={k} label={label}><input className="input" value={item[k] ?? ''} onChange={(e) => change(k, e.target.value)} {...props} /></Field>;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const utc = (s: string) => fromZoneInput(s, v.timeZone);
      const body = {
        ...v, startTime: utc(v.startTime), endTime: utc(v.endTime), registrationOpensAt: utc(v.registrationOpensAt), registrationClosesAt: utc(v.registrationClosesAt),
        agenda: v.agenda.map((a: Values) => ({ ...a, startTime: utc(a.startTime), endTime: utc(a.endTime) })), categories: lines(v.categories),
        questions: v.questions.map((q: Values) => ({ ...q, options: q.type === 'choice' ? lines(q.options) : [] })), ...(source._id ? { updatedAt: source.updatedAt } : {}),
      };
      if (source._id) { await api.put(`/admin/temp-events/${source._id}`, body); setSaved(true); await onSaved?.(); }
      else navigate(`${HOME}/events/${(await api.post('/admin/temp-events', body)).data.data._id}`, { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit}>
      <Link to={HOME} className="mb-3 inline-block py-1 text-sm underline">← Event Mode</Link>
      <PageHead title={source._id ? source.name : 'New temporary event'}>
        {source._id && <><Link className="btn-ghost" to={`${HOME}/events/${source._id}/registrations`}>Registrations</Link><button type="button" className="btn-ghost" onClick={() => preview(`event:${source._id}`)}>Preview saved version</button></>}
      </PageHead>
      {source.live && <div className="mb-5"><Alert tone="info">This event is live. What you save here is public straight away.</Alert></div>}

      <Group title="Event">
        {box('name', 'Event name', { required: true, maxLength: 120 })}
        {box('title', 'Title on the page', { required: true, maxLength: 120 })}
        {box('subtitle', 'Subtitle', { maxLength: 200 })}
        {area('description', 'Description', 5000, 5)}
        <div className="grid gap-4 sm:grid-cols-2">{box('organizer', 'Organized by', { maxLength: 120 })}{box('audience', 'Audience', { maxLength: 300 })}</div>
        <div className="grid gap-4 sm:grid-cols-2">
          <ImageField label="Banner (wide, 16:9)" hint="JPG, PNG or WebP up to 5 MB. Without one, the BEYOND emblem is shown." value={v.banner} onChange={(x) => set('banner', x)} />
          <ImageField label="Thumbnail" hint="A small picture of the event, kept with its details." value={v.thumbnail} onChange={(x) => set('thumbnail', x)} />
        </div>
      </Group>

      <Group title="Date, time and place" text="Times are typed in the time zone chosen here. Visitors see them in their own.">
        <div className="grid gap-4 sm:grid-cols-3">
          {box('startTime', 'Starts', { type: 'datetime-local', required: true })}{box('endTime', 'Ends', { type: 'datetime-local', required: true })}
          <Field label="Time zone"><select className="input" value={v.timeZone} onChange={(e) => set('timeZone', e.target.value)}>{[...new Set([v.timeZone, ...zoneList])].map((z) => <option key={z}>{z}</option>)}</select></Field>
          <Field label="Format"><select className="input" value={v.format} onChange={(e) => set('format', e.target.value)}><option value="virtual">Virtual</option><option value="in-person">In person</option><option value="hybrid">Hybrid</option></select></Field>
          {box('platform', 'Platform', { maxLength: 60, placeholder: 'Zoom' })}{box('venue', 'Address (if in person)', { maxLength: 300 })}
        </div>
        {area('formatNote', 'How it works', 500, 2)}
      </Group>

      <Group title="Meeting or livestream link" text="Never shown on the public page or in emails. A participant's own page hands it out when they press Join, if the rules below allow it.">
        {box('meetingUrl', 'Private link', { type: 'url', maxLength: 500, placeholder: 'https://', autoComplete: 'off' })}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Who may use it"><select className="input" value={v.meetingAccess} onChange={(e) => set('meetingAccess', e.target.value)}><option value="registered">Everyone who registers</option><option value="approved">Only people you approve</option><option value="private">Nobody through the website (you share it yourself)</option></select></Field>
          {box('joinOpensMinutes', 'Opens this many minutes before the start', { type: 'number', min: 0, max: 10080, required: true })}
        </div>
      </Group>

      <Group title="Registration">
        <div className="grid gap-4 sm:grid-cols-3">
          {box('registrationOpensAt', 'Opens (empty: at once)', { type: 'datetime-local' })}{box('registrationClosesAt', 'Closes (empty: when the event ends)', { type: 'datetime-local' })}
          {box('capacity', 'Maximum places (0: no limit)', { type: 'number', min: 0, max: 100000, required: true })}
        </div>
        <p className="text-sm text-soft">Name and email are always asked for.</p>
        <div className="grid gap-4 sm:grid-cols-3">
          {FIELDS.map(([k, label]) => <Field key={k} label={label}><select className="input" value={v.fields[k] ?? 'hidden'} onChange={(e) => set('fields', { ...v.fields, [k]: e.target.value })}><option value="required">Required</option><option value="optional">Optional</option><option value="hidden">Hidden</option></select></Field>)}
        </div>
        {area('categories', 'Choices for “I am a…”, one per line', 1300, 4)}
        <div><h3 className="mb-3 text-sm font-semibold">Your own questions</h3>
          <Rows name="Question" items={v.questions} onChange={(x) => set('questions', x)} blank={() => ({ id: `q${Math.random().toString(36).slice(2, 10).padEnd(6, '0')}`, label: '', type: 'text', options: '', required: false })}>
            {(q, change) => <>
              {cell(q, change, 'label', 'Question', { required: true, maxLength: 200 })}
              <Field label="Answer"><select className="input" value={q.type} onChange={(e) => change('type', e.target.value)}><option value="text">Written</option><option value="choice">One from a list</option></select></Field>
              {q.type === 'choice' && <Field label="Choices, one per line"><textarea className="input" rows={3} value={q.options} onChange={(e) => change('options', e.target.value)} /></Field>}
              <label className="flex items-center gap-3 text-sm"><input type="checkbox" className="h-5 w-5 accent-[#2057A6]" checked={q.required} onChange={(e) => change('required', e.target.checked)} />Required</label>
            </>}
          </Rows>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">{box('ctaText', 'Main button text', { required: true, maxLength: 40 })}{box('ctaUrl', 'Main button link', { maxLength: 300, placeholder: 'Empty: this registration form' }, 'A page such as /#contact or a full https:// address. It is public: never put the private link here.')}</div>
      </Group>

      <Group title="Speakers and guests" text="Kept with this event only; the summit's guest list is not touched.">
        <Rows name="Speaker" items={v.speakers} onChange={(x) => set('speakers', x)} blank={() => ({ kind: 'speaker', name: '', role: '', organization: '', biography: '', image: '', linkedin: '' })}>
          {(s, change) => <>
            <Field label="Listed under"><select className="input" value={s.kind ?? 'speaker'} onChange={(e) => change('kind', e.target.value)}><option value="speaker">Speakers</option><option value="guest">Guest list</option></select></Field>
            {cell(s, change, 'name', 'Name', { required: true, maxLength: 100 })}{cell(s, change, 'role', 'Role', { maxLength: 120 })}{cell(s, change, 'organization', 'Organization', { maxLength: 120 })}{cell(s, change, 'linkedin', 'LinkedIn', { type: 'url' })}
            <Field label="Biography"><textarea className="input" rows={3} maxLength={1500} value={s.biography} onChange={(e) => change('biography', e.target.value)} /></Field>
            <GuestPhoto key={s.image} label="Photo" value={s.image} name={s.name} role={s.role} organization={s.organization} onChange={(x) => change('image', x)} />
          </>}
        </Rows>
      </Group>

      <Group title="Agenda">
        <Field label="Agenda PDF (visitors can view or download it)" hint="PDF up to 5 MB. Choosing a new file replaces the old one once you save the event.">
          <input type="file" accept="application/pdf" className="block w-full text-sm" onChange={(e) => { uploadPdf(e.target.files?.[0]); e.target.value = ''; }} />
        </Field>
        {v.agendaPdf && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <a className="btn-sm" href={assetUrl(v.agendaPdf)} target="_blank" rel="noopener noreferrer">View current PDF</a>
            <button type="button" className="btn-sm" onClick={() => set('agendaPdf', '')}>Remove PDF</button>
          </div>
        )}
        <Rows name="Agenda item" items={v.agenda} onChange={(x) => set('agenda', x)} blank={() => { const from = v.agenda.length ? v.agenda[v.agenda.length - 1].endTime : v.startTime; return { startTime: from, endTime: '', title: '', description: '', speaker: '' }; }}>
          {(a, change) => <>
            {cell(a, change, 'startTime', 'Starts', { type: 'datetime-local', required: true })}{cell(a, change, 'endTime', 'Ends', { type: 'datetime-local', required: true })}
            {cell(a, change, 'title', 'Title', { required: true, maxLength: 200 })}{cell(a, change, 'speaker', 'Speaker', { maxLength: 200 })}{cell(a, change, 'description', 'Description', { maxLength: 1000 })}
          </>}
        </Rows>
      </Group>

      <Group title="Stage screen" text="The big screen under the agenda. Clicking it takes a registered visitor to the meeting link you added under “Meeting or livestream link”.">
        <ImageField label="Screen picture (wide, 16:9)" hint="JPG, PNG or WebP up to 5 MB. Without one, the screen shows the event’s name." value={v.screenImage} onChange={(x) => set('screenImage', x)} />
      </Group>

      <Group title="Sponsors">
        <Rows name="Sponsor" items={v.sponsors} onChange={(x) => set('sponsors', x)} blank={() => ({ name: '', category: '', logo: '', website: '' })}>
          {(s, change) => <>{cell(s, change, 'name', 'Name', { required: true, maxLength: 100 })}{cell(s, change, 'category', 'Label', { maxLength: 80 })}{cell(s, change, 'website', 'Website', { type: 'url' })}<ImageField label="Logo" value={s.logo} onChange={(x) => change('logo', x)} /></>}
        </Rows>
      </Group>

      <Group title="News ticker">
        <Rows name="Announcement" items={v.ticker} onChange={(x) => set('ticker', x)} blank={() => ({ text: '', url: '' })}>
          {(t, change) => <>{cell(t, change, 'text', 'Text', { required: true, maxLength: 200 })}{cell(t, change, 'url', 'Link (optional, public)', { maxLength: 300 })}</>}
        </Rows>
      </Group>

      <Group title="Ways to take part" text="Each appears as a card when it is switched on below and has a title or text. Links here are public.">
        {FEATURES.map(([k, label]) => {
          const f = v.features[k];
          const change = (key: string, x: unknown) => set('features', { ...v.features, [k]: { ...f, [key]: x } });
          return <details key={k} className="rounded-xl border border-line/70 p-4" open={v.visibility[k]}><summary className="cursor-pointer font-semibold">{label}</summary><div className="mt-3 grid gap-3 sm:grid-cols-2">{cell(f, change, 'title', 'Title', { maxLength: 100 })}{cell(f, change, 'text', 'Text', { maxLength: 500 })}{cell(f, change, 'buttonText', 'Button text', { maxLength: 40 })}{cell(f, change, 'url', 'Button link', { maxLength: 300 })}</div></details>;
        })}
      </Group>

      <Group title="What this event shows" text="Hidden parts are also left out by the server. Nothing you typed above is lost.">
        <PartToggles summit={false} value={v.visibility as Visibility} onChange={(x) => set('visibility', x)} />
      </Group>

      <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center gap-4 border-t border-line/60 bg-slate2 px-4 py-3 sm:-mx-6 sm:px-6 xl:-mx-8 xl:px-8">
        <button className="btn-primary" disabled={busy}>{busy ? 'Saving…' : source.live ? 'Save and update the live page' : 'Save'}</button>
        {saved && !error && <span role="status" className="text-sm text-emerald-700">Saved</span>}
        {error && <div className="min-w-0 flex-1"><Alert>{error}</Alert></div>}
      </div>
    </form>
  );
}

interface Row { _id: string; code: string; fullName: string; email: string; mobile: string; country: string; organization: string; designation: string; category: string; status: string; createdAt: string; joinedAt: string | null; answers: { label: string; value: string }[] }
export function TempEventRegistrations({ eventId }: { eventId?: string }) {
  const params = useParams();
  const id = eventId ?? params.id;
  const { user } = useAuth();
  const event = useFetch<Values>(`/admin/temp-events/${id}`);
  const list = useFetch<{ total: number; seats: number; capacity: number; stats: { views: number; joins: number }; rows: Row[] }>(`/admin/temp-events/${id}/registrations`);
  const [error, setError] = useState('');
  const [find, setFind] = useState('');
  if (user && user.role !== 'superadmin') return <Alert>Only the Super Admin can see these registrations.</Alert>;
  if (!list.data) return list.error ? <Alert>{list.error}</Alert> : <Spinner />;
  const { rows, total, seats, capacity, stats } = list.data;
  async function change(r: Row, status: string) {
    setError('');
    try { await api.patch(`/admin/temp-registrations/${r._id}`, { status }); await list.refresh(); } catch (e) { setError(errorMessage(e)); }
  }
  async function download() {
    setError('');
    try {
      const res = await api.get(`/admin/temp-events/${id}/registrations`, { params: { format: 'csv' }, responseType: 'blob' });
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(res.data), download: `${event.data?.slug ?? 'event'}-registrations.csv` });
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch (e) { setError(errorMessage(e)); }
  }
  const q = find.trim().toLowerCase();
  const shown = rows.filter((r) => !q || `${r.fullName} ${r.email} ${r.organization} ${r.code}`.toLowerCase().includes(q));
  return (
    <>
      <Link to={HOME} className="mb-3 inline-block py-1 text-sm underline">← Event Mode</Link>
      <PageHead title={`Registrations: ${event.data?.name ?? ''}`}><button type="button" className="btn-ghost" onClick={download}>Download CSV</button></PageHead>
      <p className="mb-4 text-sm text-soft">{total} registered · {seats} places taken{capacity ? ` of ${capacity}` : ''} · {stats?.views ?? 0} visits · {stats?.joins ?? 0} joined. These people are separate from the summit's registrations.</p>
      <div className="mb-4 max-w-sm"><Field label="Search"><input className="input" type="search" value={find} onChange={(e) => setFind(e.target.value)} /></Field></div>
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}
      {total > rows.length && <p className="mb-3 text-sm text-soft">Showing the newest {rows.length}. The CSV has everyone.</p>}
      <DataTable columns={['Name', 'Contact', 'Details', 'Status', 'Actions']} empty="No registrations yet." rows={shown.map((r) => ({ key: r._id, cells: [
        <span><b>{r.fullName}</b><span className="block text-xs text-soft">{r.code}</span></span>,
        <span>{r.email}{r.mobile && <span className="block text-xs text-soft">{r.mobile}</span>}</span>,
        <span>{[r.category, r.designation, r.organization, r.country].filter(Boolean).join(', ') || '—'}{r.answers.map((a) => <span key={a.label} className="block text-xs text-soft">{a.label} {a.value}</span>)}</span>,
        <span><Badge value={r.status === 'confirmed' ? 'approved' : r.status} />{r.joinedAt && <span className="block text-xs text-soft">Joined</span>}</span>,
        <span className="flex flex-wrap justify-end gap-2 md:justify-start">{r.status !== 'confirmed' && <button type="button" className="btn-sm" onClick={() => change(r, 'confirmed')}>Approve</button>}{r.status !== 'cancelled' && <button type="button" className="btn-sm" onClick={() => change(r, 'cancelled')}>Cancel</button>}</span>,
      ] }))} />
    </>
  );
}
