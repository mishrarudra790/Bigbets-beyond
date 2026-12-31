import { BASE } from '../../services/base';
import { ReactNode, useState } from 'react';
import { Link } from 'react-router-dom';
import { DataTable, PageHead } from '../../components/admin';
import { Alert, Badge, Field, Spinner } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useFetch } from '../../hooks/useFetch';
import { api, errorMessage } from '../../services/api';
import { allZones, fromZoneInput, IST } from '../../utils/format';
import { siteChanged } from './adminSite';
import { at, Confirm, EventRow, Mode, Overview, PartToggles, preview, Schedule, Status, Target } from './eventModeShared';

const MODES: [Mode, string, string][] = [
  ['normal', 'Normal Website', 'No event is shown. Visitors see the regular website: About, Contact, policies and accounts.'],
  ['summit', 'BEYOND – Global AI Summit', 'The full summit website, exactly as it is set up in the rest of this admin.'],
  ['event', 'Temporary Event', 'One smaller event, chosen below. The summit is hidden until you bring it back.'],
];
const Card = ({ title, text, children }: { title: string; text?: string; children: ReactNode }) => (
  <section className="glass mb-6 p-5"><h2 className="font-semibold">{title}</h2>{text && <p className="mt-1 max-w-3xl text-sm text-soft">{text}</p>}<div className="mt-4">{children}</div></section>
);
const live = (a: Target, b: Target) => a.mode === b.mode && (a.mode !== 'event' || a.eventId === b.eventId);

/** Super Admin only: which event the public website shows, now and later. */
export default function EventModeAdmin() {
  const { user } = useAuth();
  const { data, error, reload } = useFetch<Overview>('/admin/event-mode');
  const [ask, setAsk] = useState<ReactNode>(null);
  const [failed, setFailed] = useState('');
  if (user && user.role !== 'superadmin') return <Alert>Only the Super Admin can manage Event Mode.</Alert>;
  if (error && !data) return <Alert>{error}</Alert>;
  if (!data) return <Spinner />;

  const close = () => setAsk(null);
  const send = async (url: string, body: object) => { try { await api.post(url, { ...body, version: data.version, confirm: true }); } finally { await reload(); siteChanged(); } };
  const activate = (t: Target, name: string) => setAsk(<Confirm title={`Activate ${name}?`} action="Activate" onClose={close} onConfirm={() => send('/admin/event-mode/switch', t)}><p className="text-sm text-soft">Now showing: <b>{data.name}</b>. After this: <b>{name}</b>.</p></Confirm>);
  const restore = () => data.previous && setAsk(<Confirm title={`Restore ${data.previous.name}?`} action="Restore" onClose={close} onConfirm={() => send('/admin/event-mode/restore', {})} />);
  async function status(e: EventRow, to: Status) {
    setFailed('');
    try { await api.post(`/admin/temp-events/${e._id}/status`, { status: to }); } catch (err) { setFailed(errorMessage(err)); }
    await reload();
    siteChanged();
  }
  async function cancel(s: Schedule) {
    setFailed('');
    try { await api.delete(`/admin/event-mode/schedules/${s._id}`); } catch (err) { setFailed(errorMessage(err)); }
    await reload();
  }
  const nameOf = (t: { mode: string; eventId: string | null }) => (t.mode === 'previous' ? 'the previous mode' : t.mode === 'event' ? data.events.find((e) => e._id === t.eventId)?.name ?? 'Temporary event' : MODES.find((m) => m[0] === t.mode)![1]);

  return (
    <>
      <PageHead title="Event Mode" />
      <p className="mb-5 max-w-3xl text-sm text-soft">Choose which event visitors see. Changes go live straight away without a new deployment; pages already open follow within a minute.</p>
      {(failed || error) && <div className="mb-4"><Alert>{failed || error}</Alert></div>}

      <section className="glass mb-6 flex flex-wrap items-center justify-between gap-4 p-5" aria-label="Current active mode">
        <div role="status">
          <p className="text-sm text-soft">Current active mode</p>
          <p className="text-xl font-semibold">{data.name}</p>
          <p className="mt-1 text-xs text-soft">{data.changedAt ? `Since ${new Date(data.changedAt).toLocaleString()} · ${data.changedBy}` : 'The website has not been switched yet.'}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href={`${BASE}/`} target="_blank" rel="noreferrer" className="btn-ghost">Open the website</a>
          {data.previous && <button type="button" className="btn-ghost" disabled={Boolean(data.previous.blocked)} title={data.previous.blocked ?? undefined} onClick={restore}>Restore previous mode: {data.previous.name}</button>}
          {data.mode === 'event' && <button type="button" className="btn-primary" onClick={() => setAsk(<Deactivate data={data} onClose={close} onSend={(t) => send('/admin/event-mode/switch', t)} />)}>Deactivate event</button>}
        </div>
      </section>

      <Switcher key={data.version} data={data} onActivate={activate} />

      <Card title="Temporary events" text="Each event has its own page, registrations, speakers, agenda, sponsors and meeting link. None of it is mixed with the summit. Publishing makes an event ready; it is public only once activated.">
        <Link to="/admin/dashboard/event-mode/events/new" className="btn-primary mb-4">New temporary event</Link>
        <DataTable columns={['Event', 'When', 'Status', 'Registrations', 'Actions']} empty="No temporary events yet." rows={data.events.map((e) => {
          const shown = data.mode === 'event' && data.eventId === e._id;
          return { key: e._id, cells: [
            <b>{e.name}</b>, at(e.startTime, e.timeZone),
            <span className="inline-flex flex-wrap gap-1"><Badge value={e.status} />{shown && <Badge value="live now" />}</span>,
            <span>{e.seats}{e.capacity ? ` of ${e.capacity}` : ''}<span className="block text-xs text-soft">{e.stats.views} visits · {e.stats.joins} joined</span></span>,
            <span className="flex flex-wrap justify-end gap-2 md:justify-start">
              <Link className="btn-sm" to={`/admin/dashboard/event-mode/events/${e._id}`}>Edit</Link>
              <Link className="btn-sm" to={`/admin/dashboard/event-mode/events/${e._id}/registrations`}>Registrations</Link>
              <button type="button" className="btn-sm" onClick={() => preview(`event:${e._id}`)}>Preview</button>
              {e.status === 'draft' && <button type="button" className="btn-sm" onClick={() => status(e, 'published')}>Publish</button>}
              {e.status === 'published' && !shown && <button type="button" className="btn-sm" onClick={() => activate({ mode: 'event', eventId: e._id }, e.name)}>Activate</button>}
              {e.status === 'published' && !shown && <button type="button" className="btn-sm" onClick={() => status(e, 'draft')}>Back to draft</button>}
              {e.status === 'published' && <button type="button" className="btn-sm" onClick={() => status(e, 'completed')}>Mark completed</button>}
              {(e.status === 'completed' || e.status === 'archived') && <button type="button" className="btn-sm" onClick={() => status(e, e.status === 'archived' ? 'draft' : 'published')}>{e.status === 'archived' ? 'Take out of archive' : 'Reopen'}</button>}
              {e.status !== 'archived' && !shown && <button type="button" className="btn-sm" onClick={() => status(e, 'archived')}>Archive</button>}
            </span>,
          ] };
        })} />
      </Card>

      <Card title="Scheduled changes" text="The website switches by itself at these times. An event that is not published when its time comes is skipped, and the website stays as it was.">
        <div className="grid gap-5 xl:grid-cols-2">
          <ScheduleForm key={`a${data.version}`} kind="activate" data={data} onAsk={(body, text) => setAsk(<Confirm title="Schedule activation?" action="Schedule" onClose={close} onConfirm={() => send('/admin/event-mode/schedules', body)}><p className="text-sm text-soft">{text}</p></Confirm>)} />
          <ScheduleForm key={`d${data.version}`} kind="deactivate" data={data} onAsk={(body, text) => setAsk(<Confirm title="Schedule deactivation?" action="Schedule" onClose={close} onConfirm={() => send('/admin/event-mode/schedules', body)}><p className="text-sm text-soft">{text}</p></Confirm>)} />
        </div>
        <div className="mt-5"><DataTable columns={['When', 'Change', 'Status', '']} empty="Nothing is scheduled." rows={data.schedules.map((s) => ({ key: s._id, cells: [
          at(s.at, s.timeZone),
          s.action === 'activate' ? `Activate ${nameOf(s)}` : `Deactivate ${nameOf(s)}, then show ${nameOf(s.restore!)}`,
          <span><Badge value={s.status} />{s.note && <span className="mt-1 block text-xs text-soft">{s.note}</span>}</span>,
          s.status === 'pending' ? <button type="button" className="btn-sm" onClick={() => cancel(s)}>Cancel</button> : '',
        ] }))} /></div>
      </Card>

      <SummitParts key={`v${data.version}`} data={data} onSaved={reload} />
      <NormalPage key={`n${data.version}`} data={data} onSaved={reload} />

      <Card title="Change history" text="Who changed what, and when. Entries cannot be edited or removed here.">
        <DataTable columns={['When', 'Who', 'What']} rows={data.history.map((h) => ({ key: h.id, cells: [new Date(h.at).toLocaleString(), h.by || '—', <span>{WHAT[h.action] ?? h.action}: {h.target}{note(h.detail) && <span className="block text-xs text-soft">{note(h.detail)}</span>}</span>] }))} />
      </Card>
      {ask}
    </>
  );
}
const WHAT: Record<string, string> = {
  'eventmode.switch': 'Activated', 'eventmode.restore': 'Restored', 'eventmode.visibility': 'Changed what is shown for', 'eventmode.normalpage': 'Changed the text of', 'eventmode.schedule': 'Scheduled', 'eventmode.schedule.cancel': 'Cancelled the schedule for',
  'eventmode.schedule.applied': 'Schedule applied', 'eventmode.schedule.skipped': 'Schedule skipped', 'tempevent.create': 'Created', 'tempevent.update': 'Edited', 'tempevent.guests': 'Changed the guests of', 'tempevent.status': 'Changed status of', 'tempevent.archive': 'Archived', 'tempevent.export': 'Exported registrations of', 'tempevent.registration': 'Changed registration',
};
const note = (d?: any) => !d ? '' : [d.from && (d.to ? `${d.from} → ${d.to}` : `Before: ${d.from}`), d.changed?.join(', '), d.action && d.at && `${d.action} at ${at(d.at, d.timeZone ?? IST)}`, d.then && `then ${d.then}`, d.note].filter(Boolean).join(' · ');

function TargetSelect({ label, value, onChange, data, previous = false, events = true, ready = false }: { label: string; value: string; onChange: (v: string) => void; data: Overview; previous?: boolean; events?: boolean; ready?: boolean }) {
  return (
    <Field label={label}>
      <select className="input" required value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Choose…</option>
        {previous && <option value="previous">The mode shown before the event</option>}
        <option value="normal">Normal Website</option>
        <option value="summit">BEYOND – Global AI Summit</option>
        {events && data.events.filter((e) => (ready ? e.status === 'published' : e.status === 'draft' || e.status === 'published')).map((e) => <option key={e._id} value={e._id}>{e.name}{e.status === 'draft' ? ' (draft)' : ''}</option>)}
      </select>
    </Field>
  );
}
const toTarget = (v: string): any => (['normal', 'summit', 'previous'].includes(v) ? { mode: v, eventId: null } : { mode: 'event', eventId: v });

function Switcher({ data, onActivate }: { data: Overview; onActivate: (t: Target, name: string) => void }) {
  const ready = data.events.filter((e) => e.status !== 'archived');
  const [mode, setMode] = useState<Mode>(data.mode);
  const [eventId, setEventId] = useState(data.eventId ?? ready[0]?._id ?? '');
  const event = ready.find((e) => e._id === eventId);
  const t: Target = { mode, eventId: mode === 'event' ? eventId : null };
  const isLive = live(t, data);
  const draft = mode === 'event' && event?.status !== 'published';
  return (
    <Card title="Select event mode">
      <fieldset className="grid gap-3 lg:grid-cols-3">
        <legend className="sr-only">Event mode</legend>
        {MODES.map(([key, name, text]) => (
          <label key={key} className={`flex cursor-pointer gap-3 rounded-xl border p-4 ${mode === key ? 'border-electric bg-electric/10' : 'border-line hover:border-electric/60'}`}>
            <input type="radio" name="mode" className="mt-1 h-4 w-4 shrink-0 accent-[#2057A6]" checked={mode === key} onChange={() => setMode(key)} />
            <span><b className="block">{name}{data.mode === key && <span className="ml-2 text-xs font-semibold text-emerald-700">Active</span>}</b><span className="mt-1 block text-sm text-soft">{text}</span></span>
          </label>
        ))}
      </fieldset>
      {mode === 'event' && (
        <div className="mt-4 max-w-xl"><Field label="Select temporary event" hint={event && draft ? `This event is ${event.status}. Publish it below before activating it.` : undefined}>
          <select className="input" value={eventId} onChange={(e) => setEventId(e.target.value)}>{ready.map((e) => <option key={e._id} value={e._id}>{e.name} ({e.status})</option>)}</select>
        </Field></div>
      )}
      <div className="mt-5 flex flex-wrap gap-3">
        <button type="button" className="btn-ghost" disabled={mode === 'event' && !event} onClick={() => preview(mode === 'event' ? `event:${eventId}` : mode)}>Preview</button>
        <button type="button" className="btn-primary" disabled={isLive || draft} onClick={() => onActivate(t, mode === 'event' ? event!.name : MODES.find((m) => m[0] === mode)![1])}>{isLive ? 'Already active' : 'Activate'}</button>
      </div>
    </Card>
  );
}

function Deactivate({ data, onClose, onSend }: { data: Overview; onClose: () => void; onSend: (t: Target) => Promise<unknown> }) {
  const [to, setTo] = useState<Mode>(data.previous && data.previous.mode !== 'event' ? data.previous.mode : 'normal');
  return (
    <Confirm title={`Deactivate ${data.name}?`} action="Deactivate" onClose={onClose} onConfirm={() => onSend({ mode: to as Mode, eventId: null })}>
      <TargetSelect label="Show instead" value={to} onChange={(v) => setTo(v as Mode)} data={data} events={false} />
    </Confirm>
  );
}

function ScheduleForm({ kind, data, onAsk }: { kind: 'activate' | 'deactivate'; data: Overview; onAsk: (body: object, text: string) => void }) {
  const [what, setWhat] = useState('');
  const [then, setThen] = useState(kind === 'deactivate' ? 'normal' : '');
  const [when, setWhen] = useState('');
  const [zone, setZone] = useState(IST);
  const iso = fromZoneInput(when, zone);
  return (
    <form className="space-y-3 rounded-xl border border-line/70 p-4" onSubmit={(e) => { e.preventDefault(); onAsk({ action: kind, ...toTarget(what), restore: kind === 'deactivate' ? toTarget(then) : null, at: iso, timeZone: zone }, `${kind === 'activate' ? 'It goes live' : 'It is taken down'} on ${at(iso, zone)}.`); }}>
      <h3 className="font-semibold">{kind === 'activate' ? 'Schedule activation' : 'Schedule deactivation'}</h3>
      <TargetSelect label={kind === 'activate' ? 'Show' : 'Take down'} value={what} onChange={setWhat} data={data} />
      {kind === 'deactivate' && <TargetSelect label="Then show" value={then} onChange={setThen} data={data} previous />}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Date and time"><input type="datetime-local" required className="input" value={when} onChange={(e) => setWhen(e.target.value)} /></Field>
        <Field label="Time zone"><select className="input" value={zone} onChange={(e) => setZone(e.target.value)}>{allZones().map((z) => <option key={z}>{z}</option>)}</select></Field>
      </div>
      <button className="btn-ghost">{kind === 'activate' ? 'Schedule activation' : 'Schedule deactivation'}</button>
    </form>
  );
}

function useSave(url: string, version: number, onSaved: () => Promise<unknown>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async (body: object) => {
    setBusy(true);
    setError('');
    try { await api.put(url, { version, ...body }); await onSaved(); } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  return { busy, error, save };
}
function SummitParts({ data, onSaved }: { data: Overview; onSaved: () => Promise<unknown> }) {
  const [value, setValue] = useState(data.visibility);
  const { busy, error, save } = useSave('/admin/event-mode/visibility', data.version, onSaved);
  const changed = JSON.stringify(value) !== JSON.stringify(data.visibility);
  return (
    <Card title="What the BEYOND summit shows" text="These apply whenever the summit is active. Hidden parts are also closed on the server; nothing in them is deleted. The 3D venue walks past the guests, stage and networking floors, so if one of those is hidden the standard opening is shown instead.">
      <PartToggles summit value={value} onChange={setValue} />
      {error && <div className="mt-4"><Alert>{error}</Alert></div>}
      <button type="button" className="btn-primary mt-5" disabled={!changed || busy} onClick={() => save({ visibility: value })}>{busy ? 'Saving…' : 'Save'}</button>
    </Card>
  );
}
function NormalPage({ data, onSaved }: { data: Overview; onSaved: () => Promise<unknown> }) {
  const [title, setTitle] = useState(data.normalPage.title);
  const [text, setText] = useState(data.normalPage.text);
  const { busy, error, save } = useSave('/admin/event-mode/normal-page', data.version, onSaved);
  return (
    <Card title="Normal Website: opening text" text="Shown at the top of the homepage, above About and Contact, while no event is active.">
      <div className="max-w-xl space-y-3">
        <Field label="Title"><input className="input" maxLength={60} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
        <Field label="Text"><textarea className="input" rows={2} maxLength={300} value={text} onChange={(e) => setText(e.target.value)} /></Field>
        {error && <Alert>{error}</Alert>}
        <button type="button" className="btn-primary" disabled={busy || !title.trim() || (title === data.normalPage.title && text === data.normalPage.text)} onClick={() => save({ title, text })}>{busy ? 'Saving…' : 'Save'}</button>
      </div>
    </Card>
  );
}
