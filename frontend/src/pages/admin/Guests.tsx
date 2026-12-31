import { FormEvent, useState } from 'react';
import { DataTable, PageHead } from '../../components/admin';
import GuestCard, { Guest } from '../../components/guests/GuestCard';
import { Alert, Async, Badge, Field, Modal } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useFetch } from '../../hooks/useFetch';
import { api, assetUrl, errorMessage } from '../../services/api';
import { useAdminSite } from './adminSite';
import GuestPhoto from './GuestPhoto';

const CATEGORIES = ['AI Leader', 'Investor', 'Founder / Co-Founder', 'Industry Expert', 'Government Official', 'Academic Leader', 'Special Guest', 'Moderator / Host', 'Other'];
const BLANK: Guest = { name: '', role: '', organization: '', biography: '', image: '', linkedin: '', location: '', website: '', category: '', published: false, featured: false };
interface EventDoc { _id: string; name: string; updatedAt: string; guestsHeading?: string; guestsLimit?: number; speakers: Guest[] }

/** A username becomes the profile's address; anything that is not a LinkedIn profile is refused. */
function linkedinUrl(text: string): string | null {
  const t = text.trim();
  if (!t) return '';
  if (/^@?[\w%-]{3,100}$/.test(t)) return `https://www.linkedin.com/in/${t.replace(/^@/, '')}/`;
  try {
    const u = new URL(/^https?:/i.test(t) ? t : `https://${t}`);
    return /(^|\.)linkedin\.com$/i.test(u.hostname) && u.pathname.length > 1 ? u.href.replace(/^http:/, 'https:') : null;
  } catch { return null; }
}

/** Super Admin: the guests of each event. */
export default function GuestsAdmin() {
  const { user } = useAuth();
  const site = useAdminSite();
  const events = site.options.filter((o) => o.key !== 'summit' && o.key !== 'normal');
  const [chosen, setChosen] = useState('');
  const id = chosen || events.find((e) => e.key === site.key)?.key || events[0]?.key;
  if (user && user.role !== 'superadmin') return <Alert>Only the Super Admin can manage guests.</Alert>;
  if (!id) return <Alert>There is no event to add guests to yet.</Alert>;
  return (
    <>
      <PageHead title="Guest Management" />
      <div className="mb-5 max-w-md"><Field label="Event" hint="Each event keeps its own guest list."><select className="input" value={id} onChange={(e) => setChosen(e.target.value)}>{events.map((e) => <option key={e.key} value={e.key}>{e.name}</option>)}</select></Field></div>
      <EventGuests key={id} id={id} />
    </>
  );
}

function EventGuests({ id }: { id: string }) {
  const { data, loading, error, reload } = useFetch<EventDoc>(`/admin/temp-events/${id}`);
  return (
    <Async loading={loading && !data} error={data ? '' : error} retry={reload} empty={data ? false : undefined}>
      {data && <Manage data={data} reload={reload} />}
    </Async>
  );
}

function Manage({ data, reload }: { data: EventDoc; reload: () => Promise<unknown> }) {
  const guests = data.speakers.filter((s) => s.kind === 'guest');
  const [find, setFind] = useState('');
  const [category, setCategory] = useState('');
  const [sort, setSort] = useState<'order' | 'name' | 'organization'>('order');
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  const [previewing, setPreviewing] = useState<Guest | null>(null);
  const [ordering, setOrdering] = useState(false);
  const [dragged, setDragged] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [heading, setHeading] = useState(data.guestsHeading ?? 'Distinguished Guests & AI Leaders');
  const [limit, setLimit] = useState(data.guestsLimit ?? 6);

  /** Every change is saved at once; the website picks it up within a minute. */
  async function save(next: Guest[], done: string) {
    setBusy(true);
    setNotice(null);
    try {
      await api.put(`/admin/temp-events/${data._id}/guests`, { guests: next.map(({ kind: _, ...g }) => g), guestsHeading: heading.trim() || 'Distinguished Guests & AI Leaders', guestsLimit: limit, updatedAt: data.updatedAt });
      await reload();
      setNotice({ tone: 'success', text: done });
      return true;
    } catch (e) {
      setNotice({ tone: 'error', text: errorMessage(e) });
      return false;
    } finally {
      setBusy(false);
    }
  }
  const change = (i: number, patch: Partial<Guest>, done: string) => save(guests.map((g, n) => (n === i ? { ...g, ...patch } : g)), done);
  const move = (from: number, to: number) => {
    if (to < 0 || to >= guests.length || from === to) return;
    const next = [...guests];
    next.splice(to, 0, ...next.splice(from, 1));
    save(next, 'Order saved.');
  };
  const remove = (i: number) => window.confirm(`Delete ${guests[i].name}? This removes them from the website and cannot be undone.`) && save(guests.filter((_, n) => n !== i), 'Guest deleted.');

  const term = find.trim().toLowerCase();
  const rows = guests.map((g, i) => ({ g, i }))
    .filter(({ g }) => (!category || g.category === category) && (!term || `${g.name} ${g.role} ${g.organization} ${g.location ?? ''}`.toLowerCase().includes(term)));
  if (sort !== 'order') rows.sort((a, b) => a.g[sort].localeCompare(b.g[sort]));
  const count = (f: (g: Guest) => unknown) => guests.filter(f).length;
  const stats: [string, number][] = [['Total guests', guests.length], ['Published', count((g) => g.published !== false)], ['Hidden', count((g) => g.published === false)], ['Featured', count((g) => g.featured)], ['AI Leaders', count((g) => g.category === 'AI Leader')], ['Investors', count((g) => g.category === 'Investor')]];

  return (
    <>
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {stats.map(([name, value]) => <div key={name} className="glass p-4"><p className="text-xs text-soft">{name}</p><p className="mt-1 font-display text-2xl font-semibold">{value}</p></div>)}
      </div>
      <div className="mb-4 flex flex-wrap gap-2">
        <button type="button" className="btn-primary" onClick={() => setEditing('new')}>+ Add New Guest</button>
        <button type="button" className="btn-ghost" onClick={() => setOrdering(!ordering)} disabled={guests.length < 2}>{ordering ? 'Done ordering' : 'Manage display order'}</button>
      </div>
      {notice && <div className="mb-4"><Alert tone={notice.tone}>{notice.text}</Alert></div>}

      {ordering ? (
        <ol className="max-w-2xl space-y-2" aria-label="Display order">
          {guests.map((g, i) => (
            <li key={`${g.name}-${i}`} draggable onDragStart={() => setDragged(i)} onDragOver={(e) => e.preventDefault()} onDrop={() => { if (dragged !== null) move(dragged, i); setDragged(null); }} className="glass flex cursor-grab items-center gap-3 p-3">
              <span className="w-6 text-sm text-soft">{i + 1}</span><span className="flex-1 break-words font-semibold">{g.name}</span>
              <button type="button" className="btn-sm" disabled={busy || !i} onClick={() => move(i, i - 1)}>Up</button>
              <button type="button" className="btn-sm" disabled={busy || i === guests.length - 1} onClick={() => move(i, i + 1)}>Down</button>
            </li>
          ))}
        </ol>
      ) : (
        <>
          <div className="mb-3 grid gap-3 sm:grid-cols-3">
            <input type="search" className="input" placeholder="Search guests…" aria-label="Search guests" value={find} onChange={(e) => setFind(e.target.value)} />
            <select className="input" aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)}><option value="">All categories</option>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
            <select className="input" aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}><option value="order">Sort by display order</option><option value="name">Sort by name</option><option value="organization">Sort by company</option></select>
          </div>
          <DataTable empty={guests.length ? 'No guest matches.' : 'No guests yet. Add the first one.'} columns={['Photo', 'Guest name', 'Designation', 'Company', 'Location', 'Category', 'Event', 'LinkedIn', 'Status', 'Order', 'Actions']} rows={rows.map(({ g, i }) => ({ key: `${g.name}-${i}`, cells: [
            g.image ? <img src={assetUrl(g.image)} alt="" className="h-10 w-14 rounded-lg object-cover" /> : <span className="text-soft">—</span>,
            <b>{g.name}</b>, g.role, g.organization, g.location || '—', g.category || '—', data.name,
            g.linkedin ? <a className="text-neon underline" href={g.linkedin} target="_blank" rel="noopener noreferrer">Open</a> : '—',
            <span className="inline-flex flex-wrap gap-1"><Badge value={g.published === false ? 'hidden' : 'published'} />{g.featured && <Badge value="featured" />}</span>,
            i + 1,
            <span className="flex flex-wrap gap-1">
              <button type="button" className="btn-sm" onClick={() => setPreviewing(g)}>Preview</button>
              <button type="button" className="btn-sm" onClick={() => setEditing(i)}>Edit</button>
              <button type="button" className="btn-sm" disabled={busy} onClick={() => change(i, { published: g.published === false }, g.published === false ? 'Guest published.' : 'Guest hidden.')}>{g.published === false ? 'Publish' : 'Unpublish'}</button>
              <button type="button" className="btn-sm" disabled={busy} onClick={() => change(i, { featured: !g.featured }, g.featured ? 'No longer featured.' : 'Guest featured.')}>{g.featured ? 'Unfeature' : 'Feature'}</button>
              <button type="button" className="btn-sm" disabled={busy} onClick={() => remove(i)}>Delete</button>
            </span>,
          ] }))} />
        </>
      )}

      <section className="glass mt-6 max-w-2xl p-5">
        <h2 className="mb-3 font-semibold">Guest section on the website</h2>
        <div className="grid gap-3 sm:grid-cols-[1fr_10rem]">
          <Field label="Heading"><input className="input" maxLength={120} value={heading} onChange={(e) => setHeading(e.target.value)} /></Field>
          <Field label="Cards shown first"><input className="input" type="number" min={1} max={60} value={limit} onChange={(e) => setLimit(Math.max(1, Math.min(60, Number(e.target.value) || 1)))} /></Field>
        </div>
        <button type="button" className="btn-primary mt-3" disabled={busy} onClick={() => save(guests, 'Section saved.')}>Save section</button>
      </section>

      {editing !== null && (
        <GuestForm event={data.name} guest={editing === 'new' ? BLANK : { ...BLANK, ...guests[editing] }} order={editing === 'new' ? guests.length + 1 : editing + 1} total={editing === 'new' ? guests.length + 1 : guests.length} onClose={() => { if (!previewing) setEditing(null); }} onPreview={setPreviewing}
          onSave={async (g, order) => {
            const next = [...guests];
            if (editing !== 'new') next.splice(editing, 1);
            next.splice(order - 1, 0, g);
            if (await save(next, g.published ? 'Saved and published.' : 'Saved as a draft.')) setEditing(null);
          }} />
      )}
      {previewing && <Modal title="Guest card preview" onClose={() => setPreviewing(null)}><div className="mx-auto max-w-sm"><GuestCard guest={previewing} /></div></Modal>}
    </>
  );
}

function GuestForm({ event, guest, order: at, total, onClose, onSave, onPreview }: { event: string; guest: Guest; order: number; total: number; onClose: () => void; onSave: (g: Guest, order: number) => Promise<void>; onPreview: (g: Guest) => void }) {
  const [g, setG] = useState(guest);
  const [order, setOrder] = useState(at);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<Guest>) => setG((o) => ({ ...o, ...patch }));
  const link = linkedinUrl(g.linkedin);

  /** The guest as it would be saved, or nothing with the reason shown. */
  function checked(): Guest | null {
    const website = (g.website ?? '').trim();
    const problem = g.name.trim().length < 1 ? 'Enter the guest’s full name.' : !g.role.trim() ? 'Enter the designation.' : !g.organization.trim() ? 'Enter the company or organization.'
      : link === null ? 'Enter a LinkedIn profile address or username.' : website && !/^https:\/\/[^\s]+\.[^\s]+$/i.test(website) ? 'The website must start with https://' : '';
    setError(problem);
    return problem ? null : { ...g, linkedin: link!, website };
  }
  async function submit(published: boolean) {
    const ready = checked();
    if (!ready) return;
    setBusy(true);
    await onSave({ ...ready, published }, Math.max(1, Math.min(total, order)));
    setBusy(false);
  }
  const text = (key: 'name' | 'role' | 'organization' | 'location', label: string, placeholder: string, max: number) => (
    <Field label={label}><input className="input" maxLength={max} placeholder={placeholder} value={g[key] ?? ''} onChange={(e) => set({ [key]: e.target.value })} /></Field>
  );
  return (
    <Modal title={guest.name ? `Edit ${guest.name}` : 'Add New Guest'} onClose={onClose}>
      <form noValidate className="space-y-3" onSubmit={(e: FormEvent) => { e.preventDefault(); submit(true); }}>
        <GuestPhoto value={g.image} name={g.name} role={g.role} organization={g.organization} onChange={(image) => set({ image })} />
        {text('name', 'Guest full name *', 'Anil Bajpai', 100)}
        {text('role', 'Designation / job title *', 'Vice President', 120)}
        {text('organization', 'Company / organization *', 'EXL', 120)}
        {text('location', 'Location (city, country)', 'Frisco, USA', 120)}
        <Field label="LinkedIn URL or username" hint={link ? link : undefined}><input className="input" placeholder="https://www.linkedin.com/in/username/" value={g.linkedin} onChange={(e) => set({ linkedin: e.target.value })} /></Field>
        {link && <a className="btn-sm" href={link} target="_blank" rel="noopener noreferrer">Test LinkedIn Link</a>}
        <Field label="Website (optional)"><input className="input" type="url" placeholder="https://" value={g.website ?? ''} onChange={(e) => set({ website: e.target.value })} /></Field>
        <Field label="Guest category"><select className="input" value={g.category ?? ''} onChange={(e) => set({ category: e.target.value })}><option value="">Choose…</option>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></Field>
        <Field label="Event"><input className="input" value={event} readOnly /></Field>
        <Field label="Display order"><input className="input" type="number" min={1} max={total} value={order} onChange={(e) => setOrder(Number(e.target.value) || 1)} /></Field>
        <label className="flex items-center gap-3 text-sm"><input type="checkbox" className="h-5 w-5" checked={Boolean(g.featured)} onChange={(e) => set({ featured: e.target.checked })} />Featured guest</label>
        <p className="text-xs text-soft">Visibility: “Save as Draft” keeps the guest hidden, “Save & Publish” shows them on the website.</p>
        {error && <Alert>{error}</Alert>}
        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <button type="button" className="btn-sm" onClick={onClose}>Cancel</button>
          <button type="button" className="btn-sm" disabled={busy} onClick={() => submit(false)}>Save as Draft</button>
          <button type="button" className="btn-sm" onClick={() => { const ready = checked(); if (ready) onPreview(ready); }}>Preview</button>
          <button className="btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save & Publish'}</button>
        </div>
      </form>
    </Modal>
  );
}
