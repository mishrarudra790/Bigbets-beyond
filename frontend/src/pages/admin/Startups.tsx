import { FormEvent, useState } from 'react';
import { DataTable, PageHead } from '../../components/admin';
import StartupCard, { Startup } from '../../components/startups/StartupCard';
import { Alert, Async, Badge, Field, Modal } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useFetch } from '../../hooks/useFetch';
import { api, assetUrl, errorMessage } from '../../services/api';

const CATEGORIES = ['Agentic AI', 'Generative AI', 'Healthcare AI', 'FinTech', 'EdTech', 'Enterprise AI', 'Robotics', 'Cybersecurity', 'Developer Tools', 'Climate Tech'];
const VIDEO = /^https:\/\/(www\.)?(youtube\.com\/(watch\?v=|embed\/)|youtu\.be\/|vimeo\.com\/(video\/)?)[\w\-?=&%/.]+$/i;

interface Row extends Startup { priority: number; status: 'draft' | 'published'; active: boolean; archived: boolean; likes: number; videoClicks: number; websiteClicks: number; updatedAt: string }
interface Settings { enabled: boolean; heading: string; description: string; showLikes: boolean; likesEnabled: boolean; hiddenEvents: string[] }
interface Data { settings: Settings; events: { id: string; name: string }[]; startups: Row[] }
type Form = Pick<Row, 'name' | 'founder' | 'logo' | 'banner' | 'website' | 'videoUrl' | 'category' | 'description' | 'duration' | 'priority' | 'status' | 'active' | 'archived'>;
const BLANK: Form = { name: '', founder: '', logo: '', banner: '', website: '', videoUrl: '', category: '', description: '', duration: '', priority: 0, status: 'draft', active: true, archived: false };

/** Super Admin: the AI Startup Showcase. */
export default function StartupsAdmin() {
  const { user } = useAuth();
  const { data, loading, error, reload } = useFetch<Data>('/admin/startups');
  if (user && user.role !== 'superadmin') return <Alert>Only the Super Admin can manage startups.</Alert>;
  return (
    <>
      <PageHead title="AI Startup Management" />
      <Async loading={loading && !data} error={data ? '' : error} retry={reload} empty={data ? false : undefined}>
        {data && <Manage data={data} reload={reload} />}
      </Async>
    </>
  );
}

function Manage({ data, reload }: { data: Data; reload: () => Promise<unknown> }) {
  const [editing, setEditing] = useState<Row | 'new' | null>(null);
  const [previewing, setPreviewing] = useState<Startup | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  async function run(work: () => Promise<unknown>, done: string) {
    setBusy(true);
    setNotice(null);
    try {
      await work();
      await reload();
      setNotice({ tone: 'success', text: done });
    } catch (e) {
      setNotice({ tone: 'error', text: errorMessage(e) });
    }
    setBusy(false);
  }
  const patch = (s: Row, change: Partial<Form>, done: string) => run(() => api.patch(`/admin/startups/${s.id}`, change), done);
  const current = data.startups.filter((s) => !s.archived);
  const rows = showArchived ? data.startups.filter((s) => s.archived) : current;
  const move = (i: number, by: number) => {
    const ids = current.map((s) => s.id);
    ids.splice(i + by, 0, ...ids.splice(i, 1));
    run(() => api.put('/admin/startups/order', { ids }), 'Order saved.');
  };
  const sum = (key: 'likes' | 'videoClicks' | 'websiteClicks') => data.startups.reduce((n, s) => n + s[key], 0);
  const stats: [string, number][] = [['Active startups', current.filter((s) => s.active && s.status === 'published').length], ['Banner clicks to pitch video', sum('videoClicks')], ['Website clicks', sum('websiteClicks')], ['Total likes', sum('likes')]];
  const top = [...data.startups].filter((s) => s.likes).sort((a, b) => b.likes - a.likes).slice(0, 5);

  return (
    <>
      <div className="mb-3 grid grid-cols-2 gap-3 xl:grid-cols-4">
        {stats.map(([name, value]) => <div key={name} className="glass p-4"><p className="text-xs text-soft">{name}</p><p className="mt-1 font-display text-2xl font-semibold">{value}</p></div>)}
      </div>
      <p className="mb-5 text-xs text-soft">The banner opens the pitch video, so each banner click is one redirect. It is not a count of videos watched to the end.</p>
      {top.length > 0 && <p className="mb-5 text-sm"><b>Most liked:</b> {top.map((s) => `${s.name} (${s.likes})`).join(', ')}</p>}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <button type="button" className="btn-primary" onClick={() => setEditing('new')}>+ Add New Startup</button>
        <label className="flex min-h-[44px] items-center gap-2 text-sm"><input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> Show archived ({data.startups.length - current.length})</label>
      </div>
      {notice && <div className="mb-4"><Alert tone={notice.tone}>{notice.text}</Alert></div>}
      <DataTable
        columns={['Banner', 'Company', 'Founder', 'Category', 'Likes', 'Clicks', 'Publication', 'Visibility', 'Priority', 'Updated', 'Actions']}
        empty={showArchived ? 'Nothing is archived.' : 'No startups yet. Add the first one.'}
        rows={rows.map((s, i) => ({
          key: s.id,
          cells: [
            <img src={assetUrl(s.banner)} alt="" className="aspect-video w-24 rounded-lg object-cover" />,
            <b>{s.name}</b>, s.founder, s.category, s.likes, `${s.videoClicks} video · ${s.websiteClicks} website`,
            <Badge value={s.status} />, s.archived ? 'Archived' : s.active ? 'Active' : 'Inactive',
            s.priority, new Date(s.updatedAt).toLocaleDateString(),
            <div className="flex w-64 flex-wrap gap-1.5">
              <button type="button" className="btn-sm" onClick={() => setEditing(s)}>Edit</button>
              <button type="button" className="btn-sm" onClick={() => setPreviewing(s)}>Preview</button>
              {s.archived ? <button type="button" className="btn-sm" disabled={busy} onClick={() => patch(s, { archived: false }, 'Restored.')}>Restore</button> : (
                <>
                  <button type="button" className="btn-sm" disabled={busy} onClick={() => patch(s, { status: s.status === 'published' ? 'draft' : 'published' }, s.status === 'published' ? 'Unpublished.' : 'Published.')}>{s.status === 'published' ? 'Unpublish' : 'Publish'}</button>
                  <button type="button" className="btn-sm" disabled={busy} onClick={() => patch(s, { active: !s.active }, s.active ? 'Deactivated.' : 'Activated.')}>{s.active ? 'Deactivate' : 'Activate'}</button>
                  <button type="button" className="btn-sm" aria-label={`Move ${s.name} up`} disabled={busy || i === 0} onClick={() => move(i, -1)}>↑</button>
                  <button type="button" className="btn-sm" aria-label={`Move ${s.name} down`} disabled={busy || i === rows.length - 1} onClick={() => move(i, 1)}>↓</button>
                  <button type="button" className="btn-sm" disabled={busy} onClick={() => window.confirm(`Archive ${s.name}? It leaves the website. Its likes and clicks are kept, and you can restore it.`) && patch(s, { archived: true }, 'Archived.')}>Archive</button>
                </>
              )}
            </div>,
          ],
        }))}
      />
      <SettingsForm settings={data.settings} events={data.events} busy={busy} onSave={(s) => run(() => api.put('/admin/startups/settings', s), 'Settings saved.')} />
      {editing && <Editor row={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={async (text) => { setEditing(null); await reload(); setNotice({ tone: 'success', text }); }} />}
      {previewing && <Modal title="Preview" onClose={() => setPreviewing(null)}><div className="mx-auto max-w-sm"><StartupCard startup={previewing} /></div></Modal>}
    </>
  );
}

function SettingsForm({ settings, events, busy, onSave }: { settings: Settings; events: Data['events']; busy: boolean; onSave: (s: Settings) => void }) {
  const [s, setS] = useState(settings);
  const tick = (label: string, checked: boolean, change: (v: boolean) => void) => <label key={label} className="flex min-h-[36px] items-center gap-2 text-sm"><input type="checkbox" checked={checked} onChange={(e) => change(e.target.checked)} /> {label}</label>;
  return (
    <form className="glass mt-8 max-w-2xl space-y-3 p-5" onSubmit={(e) => { e.preventDefault(); onSave(s); }}>
      <h2 className="text-lg font-semibold">Showcase settings</h2>
      {tick('Show the AI Startup Showcase', s.enabled, (enabled) => setS({ ...s, enabled }))}
      <Field label="Section heading"><input className="input" required minLength={2} maxLength={80} value={s.heading} onChange={(e) => setS({ ...s, heading: e.target.value })} /></Field>
      <Field label="Section description"><textarea className="input" rows={2} maxLength={300} value={s.description} onChange={(e) => setS({ ...s, description: e.target.value })} /></Field>
      {tick('Show like counts', s.showLikes, (showLikes) => setS({ ...s, showLikes }))}
      {tick('Let signed-in people like startups', s.likesEnabled, (likesEnabled) => setS({ ...s, likesEnabled }))}
      <fieldset>
        <legend className="label">Show it on these events (Event Mode)</legend>
        {events.map((e) => tick(e.name, !s.hiddenEvents.includes(e.id), (on) => setS({ ...s, hiddenEvents: on ? s.hiddenEvents.filter((id) => id !== e.id) : [...s.hiddenEvents, e.id] })))}
      </fieldset>
      <button className="btn-primary" disabled={busy}>Save settings</button>
    </form>
  );
}

/** A picture for the card, made no wider than needed before it is uploaded, so pages load quickly. */
function Picture({ label, value, width, shape, onChange }: { label: string; value: string; width: number; shape: string; onChange: (url: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function choose(file?: File) {
    if (!file) return;
    setError('');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return setError('Choose a JPG, PNG or WebP image.');
    if (file.size > 5 * 1024 * 1024) return setError('The image is larger than 5 MB.');
    setBusy(true);
    try {
      const img = await createImageBitmap(file);
      const out = document.createElement('canvas');
      out.width = Math.min(width, img.width);
      out.height = Math.round((out.width * img.height) / img.width);
      out.getContext('2d')!.drawImage(img, 0, 0, out.width, out.height);
      const blob = await new Promise<Blob>((done, fail) => out.toBlob((b) => (b ? done(b) : fail(new Error())), 'image/webp', 0.88));
      const body = new FormData();
      body.append('image', blob, 'startup.webp');
      onChange((await api.post('/admin/event-mode/image', body)).data.data.url);
    } catch (e) {
      setError(errorMessage(e));
    }
    setBusy(false);
  }
  return (
    <div>
      <p className="label">{label}</p>
      <input type="file" accept="image/jpeg,image/png,image/webp" aria-label={label} className="block w-full text-sm" onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ''; }} />
      {busy && <p className="mt-1 text-xs text-soft">Uploading…</p>}
      {value && <div className="mt-2 flex items-end gap-3"><img src={assetUrl(value)} alt={`${label} preview`} className={`${shape} rounded-xl border border-line object-cover`} /><button type="button" className="btn-sm" onClick={() => onChange('')}>Remove</button></div>}
      {error && <div className="mt-2"><Alert>{error}</Alert></div>}
    </div>
  );
}

function Editor({ row, onClose, onSaved }: { row: Row | null; onClose: () => void; onSaved: (text: string) => void }) {
  const [f, setF] = useState<Form>(() => (row ? Object.fromEntries(Object.keys(BLANK).map((k) => [k, row[k as keyof Form]])) as Form : BLANK));
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (change: Partial<Form>) => setF((x) => ({ ...x, ...change }));

  async function save(status: Form['status']) {
    const missing = ([['name', 'Company name'], ['founder', 'Founder name'], ['banner', 'Startup banner'], ['website', 'Website address'], ['videoUrl', 'Pitch video address'], ['category', 'Category'], ['description', 'Description']] as const).filter(([k]) => !f[k].trim()).map(([, n]) => n);
    if (missing.length) return setError(`Still needed: ${missing.join(', ')}.`);
    const website = /^https?:\/\//i.test(f.website.trim()) ? f.website.trim() : `https://${f.website.trim()}`;
    if (!/^https?:\/\/[^\s/]+\.[^\s]+$/i.test(website)) return setError('Enter a full website address, such as https://example.com.');
    if (!VIDEO.test(f.videoUrl.trim())) return setError('Use a YouTube or Vimeo link that starts with https://.');
    if (f.description.trim().length < 10) return setError('Write at least a short sentence in the description.');
    setBusy(true);
    setError('');
    try {
      const body = { ...f, website, videoUrl: f.videoUrl.trim(), status };
      if (row) await api.patch(`/admin/startups/${row.id}`, body);
      else await api.post('/admin/startups', body);
      onSaved(status === 'published' ? 'Published. The website shows it on the next visit.' : 'Saved as a draft.');
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }
  const text = (key: 'name' | 'founder' | 'website' | 'videoUrl' | 'duration', label: string, placeholder: string, max: number) => (
    <Field label={label}><input className="input" maxLength={max} placeholder={placeholder} value={f[key]} onChange={(e) => set({ [key]: e.target.value })} /></Field>
  );
  return (
    <Modal title={row ? `Edit ${row.name}` : 'Add New Startup'} onClose={onClose}>
      <form noValidate className="space-y-3" onSubmit={(e: FormEvent) => { e.preventDefault(); save('published'); }}>
        {text('name', 'Company name *', 'Acme AI', 100)}
        {text('founder', 'Founder / owner name *', 'Asha Rao', 100)}
        <Picture label="Startup banner * (best at 1280 × 720)" value={f.banner} width={1280} shape="aspect-video w-56" onChange={(banner) => set({ banner })} />
        <Picture label="Company logo (optional)" value={f.logo} width={240} shape="h-16 w-16" onChange={(logo) => set({ logo })} />
        {text('website', 'Company website *', 'https://example.com', 500)}
        {text('videoUrl', 'Pitch video (YouTube or Vimeo) *', 'https://youtu.be/…', 500)}
        <Field label="Category *"><input className="input" list="startup-categories" maxLength={60} placeholder="Agentic AI" value={f.category} onChange={(e) => set({ category: e.target.value })} /></Field>
        <datalist id="startup-categories">{CATEGORIES.map((c) => <option key={c} value={c} />)}</datalist>
        <Field label="Company description *" hint={`${f.description.length}/600`}><textarea className="input" rows={4} maxLength={600} value={f.description} onChange={(e) => set({ description: e.target.value })} /></Field>
        {text('duration', 'Video duration (optional)', '3:20', 20)}
        <Field label="Display priority" hint="Lower numbers come first."><input className="input" type="number" min={0} max={9999} value={f.priority} onChange={(e) => set({ priority: Math.max(0, Math.min(9999, Math.round(Number(e.target.value) || 0))) })} /></Field>
        <Field label="Visibility"><select className="input" value={f.active ? 'on' : 'off'} onChange={(e) => set({ active: e.target.value === 'on' })}><option value="on">Active</option><option value="off">Inactive</option></select></Field>
        {preview && <div className="mx-auto max-w-sm"><StartupCard startup={{ ...f, id: 'preview', likes: row?.likes ?? 0 }} /></div>}
        {error && <Alert>{error}</Alert>}
        <div className="flex flex-wrap gap-2 pt-2">
          <button className="btn-primary" disabled={busy}>Publish Startup</button>
          <button type="button" className="btn-ghost" disabled={busy} onClick={() => save('draft')}>Save as Draft</button>
          <button type="button" className="btn-ghost" aria-pressed={preview} onClick={() => setPreview(!preview)}>{preview ? 'Hide preview' : 'Preview Startup'}</button>
          <button type="button" className="btn-sm" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Modal>
  );
}
