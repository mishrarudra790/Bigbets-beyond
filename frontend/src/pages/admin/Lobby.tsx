import { BASE } from '../../services/base';
import { ReactNode, useCallback, useEffect, useState } from 'react';
import { DataTable, FieldDef, FormModal, PageHead } from '../../components/admin';
import SectionCard from '../../components/lobby/SectionCard';
import Ticker from '../../components/lobby/Ticker';
import type { LobbyKey, News, NewsItem, SectionContent } from '../../components/lobby/types';
import { Alert, Async, Badge, Field, Spinner } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useFetch } from '../../hooks/useFetch';
import { api, assetUrl, errorMessage } from '../../services/api';
import { fromZoneInput, toZoneInput } from '../../utils/format';

const TITLES: Record<LobbyKey | 'news', string> = {
  stage: 'Manage Main Stage', rooms: 'Manage Small Rooms', startup: 'Manage Startup Zone', price: 'Manage Price Section', news: 'Manage Live News',
};
const LINK_HINT = 'A page on this site (for example /virtual-rooms) or a full https:// address.';
type Notice = { tone: 'success' | 'error'; text: string } | null;

/** Draft and published copies of one section, with Save draft and Publish. */
function useDraft<T>(key: string) {
  const [draft, setDraft] = useState<T | null>(null);
  const [published, setPublished] = useState<T | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api.get(`/admin/lobby/${key}`).then(
      (r) => { setDraft(r.data.data.draft); setPublished(r.data.data.published); },
      (e) => setNotice({ tone: 'error', text: errorMessage(e) }),
    );
  }, [key]);
  useEffect(load, [load]);

  async function save(publish: boolean) {
    setBusy(true);
    setNotice(null);
    try {
      const d = (await api.put(`/admin/lobby/${key}${publish ? '?publish=true' : ''}`, draft)).data.data;
      setDraft(d.draft);
      setPublished(d.published);
      setNotice({ tone: 'success', text: publish ? 'Published. Attendees see it within a few seconds.' : 'Draft saved. Attendees still see the published version.' });
    } catch (e) {
      setNotice({ tone: 'error', text: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  }
  const set = (patch: Partial<T>) => { setNotice(null); setDraft((d) => (d ? { ...d, ...patch } : d)); };
  const changed = JSON.stringify(draft) !== JSON.stringify(published);
  return { draft, set, save, busy, notice, changed };
}

function Actions({ busy, changed, notice, save, children }: { busy: boolean; changed: boolean; notice: Notice; save: (publish: boolean) => void; children?: ReactNode }) {
  return (
    <div className="space-y-3">
      {changed && <p className="text-xs text-amber-700">The version below is not published yet.</p>}
      {notice && <Alert tone={notice.tone === 'success' ? 'success' : undefined}>{notice.text}</Alert>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-ghost" disabled={busy} onClick={() => save(false)}>Save draft</button>
        <button type="button" className="btn-primary" disabled={busy} onClick={() => save(true)}>Publish</button>
        {children}
      </div>
    </div>
  );
}

function ImagePicker({ value, onChange }: { value: string; onChange: (url: string) => void }) {
  const [error, setError] = useState('');
  async function upload(file?: File) {
    if (!file) return;
    setError('');
    try {
      const form = new FormData();
      form.append('image', file);
      onChange((await api.post('/admin/lobby/image', form)).data.data.url);
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  return (
    <div>
      <p className="label">Background image</p>
      {value && <img src={assetUrl(value)} alt="" className="mb-2 h-20 rounded-lg object-cover" />}
      <input type="file" aria-label="Upload background image" accept="image/jpeg,image/png,image/webp" className="block w-full text-sm" onChange={(e) => upload(e.target.files?.[0])} />
      <p className="mt-1 text-xs text-soft">PNG, JPG or WEBP, up to 5 MB. A wide image (about 1600 × 700) works best.</p>
      {value && <button type="button" className="btn-sm mt-2" onClick={() => onChange('')}>Remove image</button>}
      {error && <p className="mt-1 text-xs text-red-700">{error}</p>}
    </div>
  );
}

const Toggle = ({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) => (
  <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-[#2057A6]" checked={checked} onChange={(e) => onChange(e.target.checked)} /><span>{label}</span></label>
);

function SectionEditor({ kind }: { kind: LobbyKey }) {
  const { draft, set, save, busy, notice, changed } = useDraft<SectionContent>(kind);
  if (!draft) return notice ? <Alert>{notice.text}</Alert> : <Spinner />;
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <div className="glass space-y-4 p-5">
        <Field label="Section title"><input className="input" maxLength={80} value={draft.title} onChange={(e) => set({ title: e.target.value })} /></Field>
        <Field label="Description"><textarea className="input" rows={3} maxLength={400} value={draft.description} onChange={(e) => set({ description: e.target.value })} /></Field>
        <ImagePicker value={draft.image} onChange={(image) => set({ image })} />
        <Field label="Redirection URL" hint={LINK_HINT}><input className="input" value={draft.url} onChange={(e) => set({ url: e.target.value.trim() })} /></Field>
        <Field label="Button text"><input className="input" maxLength={40} value={draft.buttonText} onChange={(e) => set({ buttonText: e.target.value })} /></Field>
        {kind === 'stage' && (
          <Field label="Status badge">
            <select className="input" value={draft.status} onChange={(e) => set({ status: e.target.value as SectionContent['status'] })}>
              <option value="none">No badge</option><option value="upcoming">Upcoming</option><option value="live">LIVE</option>
            </select>
          </Field>
        )}
        <Toggle label="Show this section on the homepage" checked={draft.enabled} onChange={(enabled) => set({ enabled })} />
        <Toggle label="Give an external (https) link to confirmed attendees only. Visitors are asked to book a seat." checked={draft.attendeesOnly} onChange={(attendeesOnly) => set({ attendeesOnly })} />
        <Actions busy={busy} changed={changed} notice={notice} save={save}>
          {draft.url && <a className="btn-sm" href={draft.url} target="_blank" rel="noopener noreferrer">Test link ↗</a>}
        </Actions>
      </div>
      <div>
        <p className="label">Preview {draft.enabled ? '' : '(hidden on the homepage)'}</p>
        <div className={draft.enabled ? '' : 'opacity-40'}><SectionCard kind={kind} section={draft} preview /></div>
      </div>
    </div>
  );
}

interface AdminRoom { _id: string; name: string; description: string; expert: string; image: string; link: string; active: boolean; order: number }

const ROOM_FIELDS: FieldDef[] = [
  { name: 'name', label: 'Room name', required: true },
  { name: 'expert', label: 'Expert name' },
  { name: 'description', label: 'Description', type: 'textarea', rows: 3 },
  { name: 'image', label: 'Room image', type: 'image' },
  { name: 'link', label: 'Joining link', hint: `${LINK_HINT} Only confirmed attendees receive it.` },
  { name: 'order', label: 'Display order', type: 'number' },
  { name: 'active', label: 'Active (shown to attendees)', type: 'checkbox' },
];

const roomBody = (r: Partial<AdminRoom>) => ({
  name: r.name, expert: r.expert ?? '', description: r.description ?? '', image: r.image ?? '', link: r.link ?? '', order: Number(r.order) || 0, active: Boolean(r.active),
});

function RoomsManager() {
  const rooms = useFetch<AdminRoom[]>('/admin/lobby/rooms');
  const [editing, setEditing] = useState<Partial<AdminRoom> | null>(null);
  const [error, setError] = useState('');
  const run = async (task: () => Promise<unknown>) => {
    setError('');
    try { await task(); await rooms.reload(); } catch (e) { setError(errorMessage(e)); }
  };

  return (
    <div className="mt-10">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-lg font-semibold">Rooms</h2><p className="text-sm text-soft">Room changes go live as soon as you save them.</p></div>
        <button type="button" className="btn-primary" onClick={() => setEditing({ active: true, order: rooms.data?.length ?? 0 })}>Add room</button>
      </div>
      {error && <div className="mb-3"><Alert>{error}</Alert></div>}
      <Async loading={rooms.loading && !rooms.data} error={rooms.error} retry={rooms.reload}>
        <DataTable columns={['Room', 'Expert', 'Link', 'Status', 'Actions']} empty="No rooms yet. Add the first one."
          rows={(rooms.data ?? []).map((r) => ({
            key: r._id,
            cells: [
              <b>{r.name}</b>, r.expert || '—', <span className="break-all text-xs">{r.link || 'Not set'}</span>, <Badge value={r.active ? 'active' : 'inactive'} />,
              <div className="flex flex-wrap justify-end gap-2 md:justify-start">
                <button type="button" className="btn-sm" onClick={() => setEditing(r)}>Edit</button>
                <button type="button" className="btn-sm" onClick={() => run(() => api.put(`/admin/lobby/rooms/${r._id}`, roomBody({ ...r, active: !r.active })))}>{r.active ? 'Deactivate' : 'Activate'}</button>
                <button type="button" className="btn-sm" onClick={() => window.confirm(`Delete "${r.name}"?`) && run(() => api.delete(`/admin/lobby/rooms/${r._id}`))}>Delete</button>
              </div>,
            ],
          }))} />
      </Async>
      {editing && (
        <FormModal title={editing._id ? 'Edit room' : 'Add room'} fields={ROOM_FIELDS} source={editing} submitLabel="Save room" onClose={() => setEditing(null)}
          onSubmit={async (data) => {
            const body = roomBody(data as AdminRoom);
            await (editing._id ? api.put(`/admin/lobby/rooms/${editing._id}`, body) : api.post('/admin/lobby/rooms', body));
            setEditing(null);
            await rooms.reload();
          }} />
      )}
    </div>
  );
}

function NewsEditor() {
  const { draft, set, save, busy, notice, changed } = useDraft<News>('news');
  if (!draft) return notice ? <Alert>{notice.text}</Alert> : <Spinner />;
  const items = draft.items;
  const update = (i: number, patch: Partial<NewsItem>) => set({ items: items.map((item, x) => (x === i ? { ...item, ...patch } : item)) });
  const move = (i: number, by: number) => {
    const next = [...items];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    set({ items: next });
  };
  const filled = items.filter((i) => i.text.trim());
  return (
    <div className="space-y-5">
      {filled.length > 0 && <div><p className="label">Preview (all announcements, ignoring their schedule)</p><Ticker title={draft.title || 'Live Updates'} speed={draft.speed} items={filled} /></div>}
      <div className="glass space-y-4 p-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Label"><input className="input" maxLength={40} value={draft.title} onChange={(e) => set({ title: e.target.value })} /></Field>
          <Field label={`Scrolling speed: ${draft.speed}`} hint="Higher is faster."><input type="range" min={20} max={200} step={5} className="w-full accent-[#2057A6]" value={draft.speed} onChange={(e) => set({ speed: Number(e.target.value) })} /></Field>
        </div>
        <Toggle label="Show the news ticker on the homepage" checked={draft.enabled} onChange={(enabled) => set({ enabled })} />
      </div>
      <ol className="space-y-3">
        {items.map((item, i) => (
          <li key={i} className="glass space-y-3 p-4">
            <Field label={`Announcement ${i + 1}`}><input className="input" maxLength={200} value={item.text} onChange={(e) => update(i, { text: e.target.value })} /></Field>
            <div className="grid gap-3 md:grid-cols-3">
              <Field label="Link (optional)"><input className="input" value={item.url} onChange={(e) => update(i, { url: e.target.value.trim() })} /></Field>
              <Field label="Show from (event time, optional)"><input type="datetime-local" className="input" value={toZoneInput(item.startAt)} onChange={(e) => update(i, { startAt: fromZoneInput(e.target.value) })} /></Field>
              <Field label="Show until (event time, optional)"><input type="datetime-local" className="input" value={toZoneInput(item.endAt)} onChange={(e) => update(i, { endAt: fromZoneInput(e.target.value) })} /></Field>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn-sm" disabled={i === 0} aria-label={`Move announcement ${i + 1} up`} onClick={() => move(i, -1)}>↑</button>
              <button type="button" className="btn-sm" disabled={i === items.length - 1} aria-label={`Move announcement ${i + 1} down`} onClick={() => move(i, 1)}>↓</button>
              <button type="button" className="btn-sm" onClick={() => set({ items: items.filter((_, x) => x !== i) })}>Delete</button>
            </div>
          </li>
        ))}
      </ol>
      <button type="button" className="btn-ghost" disabled={items.length >= 30} onClick={() => set({ items: [...items, { text: '', url: '', startAt: '', endAt: '' }] })}>Add announcement</button>
      <Actions busy={busy} changed={changed} notice={notice} save={save} />
    </div>
  );
}

export default function LobbyAdmin({ section }: { section: LobbyKey | 'news' }) {
  const { user } = useAuth();
  if (user?.role !== 'superadmin') return <Alert>Only the Super Admin can manage the event lobby.</Alert>;
  return (
    <>
      <PageHead title={TITLES[section]}><a className="btn-sm" href={`${BASE}/#lobby`} target="_blank" rel="noopener noreferrer">View the lobby ↗</a></PageHead>
      {section === 'news' ? <NewsEditor /> : <SectionEditor kind={section} />}
      {section === 'rooms' && <RoomsManager />}
    </>
  );
}
