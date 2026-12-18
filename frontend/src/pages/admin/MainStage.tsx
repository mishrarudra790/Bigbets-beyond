import { useCallback, useEffect, useState } from 'react';
import { DataTable, FieldDef, FormModal, PageHead } from '../../components/admin';
import { MainStageView } from '../../components/mainstage/MainStage';
import type { StageGuest, StageSettings } from '../../components/mainstage/types';
import { Alert, Async, Field, Spinner } from '../../components/ui';
import { useFetch } from '../../hooks/useFetch';
import { api, assetUrl, errorMessage } from '../../services/api';

type Block = '' | 'no-photo' | 'no-consent' | 'hidden' | 'awaiting-approval';
interface AdminGuest extends StageGuest { approved: boolean; hidden: boolean; selfRegistered: boolean; consent: boolean; block: Block; draftBlock: Block }
type Notice = { tone: 'success' | 'error'; text: string } | null;

const STATUS: Record<Block, [string, string]> = {
  '': ['Shown', 'border-emerald-300 bg-emerald-50 text-emerald-800'],
  'awaiting-approval': ['Awaiting approval', 'border-amber-300 bg-amber-50 text-amber-800'],
  hidden: ['Hidden', 'border-line bg-ice/[0.05] text-soft'],
  'no-photo': ['No photograph', 'border-red-200 bg-red-50 text-red-700'],
  'no-consent': ['No display consent', 'border-red-200 bg-red-50 text-red-700'],
};
const Status = ({ block }: { block: Block }) => <span className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold ${STATUS[block][1]}`}>{STATUS[block][0]}</span>;

const Toggle = ({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) => (
  <label className="flex items-start gap-3 text-sm">
    <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-[#2057A6]" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    <span>{label}{hint && <span className="mt-0.5 block text-xs text-soft">{hint}</span>}</span>
  </label>
);

function BackgroundPicker({ value, onChange }: { value: string; onChange: (url: string) => void }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function upload(file?: File) {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) return setError('The image must be 5 MB or smaller.');
    setError('');
    setBusy(true);
    try {
      const form = new FormData();
      form.append('image', file);
      onChange((await api.post('/admin/main-stage/image', form)).data.data.url);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div>
      <p className="label">Auditorium background</p>
      {value ? <img src={assetUrl(value)} alt="Current auditorium background" className="mb-2 h-24 w-full rounded-lg object-cover" /> : <p className="mb-2 text-xs text-soft">Using the built-in auditorium photograph.</p>}
      <input type="file" aria-label={value ? 'Replace auditorium background' : 'Upload auditorium background'} accept="image/jpeg,image/png,image/webp" className="block w-full text-sm" disabled={busy} onChange={(e) => upload(e.target.files?.[0])} />
      <p className="mt-1 text-xs text-soft">JPG, PNG or WebP, up to 5 MB. A wide photograph (about 2400 × 1200) works best. The LED screen and guests appear in front of it.</p>
      {value && <button type="button" className="btn-sm mt-2" onClick={() => onChange('')}>Use the built-in auditorium photograph</button>}
      {error && <p className="mt-1 text-xs text-red-700">{error}</p>}
    </div>
  );
}

/** Draft and published settings, saved with Save draft and Publish. */
function useStageDraft() {
  const [draft, setDraft] = useState<StageSettings | null>(null);
  const [published, setPublished] = useState<StageSettings | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api.get('/admin/main-stage').then(
      (r) => { setDraft(r.data.data.draft); setPublished(r.data.data.published); },
      (e) => setNotice({ tone: 'error', text: errorMessage(e) }),
    );
  }, []);
  async function save(publish: boolean) {
    setBusy(true);
    setNotice(null);
    try {
      const d = (await api.put(`/admin/main-stage${publish ? '?publish=true' : ''}`, draft)).data.data;
      setDraft(d.draft);
      setPublished(d.published);
      setNotice({ tone: 'success', text: publish ? 'Published. Visitors see the changes within half a minute, without a reload.' : 'Draft saved. Visitors still see the published version.' });
    } catch (e) {
      setNotice({ tone: 'error', text: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  }
  const set = (patch: Partial<StageSettings>) => { setNotice(null); setDraft((d) => (d ? { ...d, ...patch } : d)); };
  const changed = JSON.stringify(draft) !== JSON.stringify(published);
  return { draft, published, set, save, busy, notice, changed };
}

const ADD_FIELDS: FieldDef[] = [
  { name: 'name', label: 'Name', required: true },
  { name: 'designation', label: 'Designation', required: true },
  { name: 'organization', label: 'Organisation', required: true },
  { name: 'country', label: 'Country', required: true },
  { name: 'image', label: 'Professional photograph', type: 'image', required: true, hint: 'A portrait photograph, JPG, PNG or WebP, up to 2 MB.' },
];
const EDIT_FIELDS = ADD_FIELDS.filter((f) => f.name !== 'country');

function GuestManager({ guests, reload, mode }: { guests: AdminGuest[]; reload: () => unknown; mode: StageSettings['publishMode'] }) {
  const [editing, setEditing] = useState<Partial<AdminGuest> | null>(null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (task: () => Promise<unknown>) => {
    setError('');
    setBusy(true);
    try { await task(); await reload(); } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }, [reload]);
  const patch = (g: AdminGuest, body: object) => run(() => api.patch(`/admin/main-stage/guests/${g._id}`, body));
  const move = (index: number, by: number) => {
    const ids = guests.map((g) => g._id);
    const [id] = ids.splice(index, 1);
    ids.splice(index + by, 0, id);
    return run(() => api.put('/admin/main-stage/guests/order', { ids }));
  };
  const waiting = guests.filter((g) => g.block === 'awaiting-approval').length;

  return (
    <div className="mt-10">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Elite Guest gallery</h2>
          <p className="max-w-2xl text-sm text-soft">
            Guests who complete the Elite Guest form with a photograph and agree to be shown are added automatically
            {mode === 'manual' ? ', after you approve them' : ''}. Changes here go live at once. Featured guests come first.
          </p>
        </div>
        <button type="button" className="btn-primary" onClick={() => setAdding(true)}>Add guest</button>
      </div>
      {waiting > 0 && <div className="mb-3"><Alert tone="info">{waiting} guest{waiting > 1 ? 's are' : ' is'} waiting for your approval.</Alert></div>}
      {error && <div className="mb-3"><Alert>{error}</Alert></div>}
      <DataTable columns={['Order', 'Guest', 'Source', 'Status', 'Actions']} empty="No Elite Guests yet. Share the Elite Guest form, or add a guest here."
        rows={guests.map((g, i) => ({
          key: g._id,
          cells: [
            <div className="flex gap-1">
              <button type="button" className="btn-sm !min-h-[32px] !px-2" disabled={busy || i === 0} aria-label={`Move ${g.name} up`} onClick={() => move(i, -1)}>↑</button>
              <button type="button" className="btn-sm !min-h-[32px] !px-2" disabled={busy || i === guests.length - 1} aria-label={`Move ${g.name} down`} onClick={() => move(i, 1)}>↓</button>
            </div>,
            <div className="flex items-center gap-3 text-left">
              {g.image ? <img src={assetUrl(g.image)} alt="" loading="lazy" className="h-14 w-11 shrink-0 rounded-lg object-cover" /> : <span className="flex h-14 w-11 shrink-0 items-center justify-center rounded-lg bg-ice/[0.06] text-[10px] text-soft">No photo</span>}
              <div className="min-w-0">
                <p className="font-semibold">{g.name}{g.featured && <span className="ml-2 rounded-full bg-electric px-2 py-0.5 text-[10px] font-bold uppercase text-white">Featured</span>}</p>
                <p className="text-xs text-soft">{g.designation}</p>
                <p className="text-xs font-semibold text-neon">{g.organization}</p>
              </div>
            </div>,
            <span className="text-xs">{g.selfRegistered ? 'Elite Guest form' : 'Added by organisers'}</span>,
            <Status block={g.block} />,
            <div className="flex flex-wrap justify-end gap-2 md:justify-start">
              {mode === 'manual' && g.image && !g.hidden && (
                <button type="button" className="btn-sm" disabled={busy} onClick={() => patch(g, { approved: !g.approved })}>{g.approved ? 'Withdraw approval' : 'Approve'}</button>
              )}
              <button type="button" className="btn-sm" disabled={busy} onClick={() => patch(g, { featured: !g.featured })}>{g.featured ? 'Unfeature' : 'Feature'}</button>
              <button type="button" className="btn-sm" disabled={busy} onClick={() => patch(g, { hidden: !g.hidden })}>{g.hidden ? 'Show' : 'Hide'}</button>
              <button type="button" className="btn-sm" disabled={busy} onClick={() => setEditing(g)}>Edit</button>
              {g.image && (
                <button type="button" className="btn-sm" disabled={busy}
                  onClick={() => window.confirm(`Remove ${g.name}'s portrait? They leave the gallery until a new photograph is added.`) && patch(g, { image: '' })}>Remove portrait</button>
              )}
            </div>,
          ],
        }))} />
      {adding && (
        <FormModal title="Add Elite Guest" fields={ADD_FIELDS} source={{}} submitLabel="Add to gallery" onClose={() => setAdding(false)}
          onSubmit={async (data) => { await api.post('/admin/main-stage/guests', data); setAdding(false); await reload(); }} />
      )}
      {editing && (
        <FormModal title={`Edit ${editing.name}`} fields={EDIT_FIELDS} source={editing} submitLabel="Save guest" onClose={() => setEditing(null)}
          onSubmit={async (data) => {
            await api.patch(`/admin/main-stage/guests/${editing._id}`, { name: data.name, designation: data.designation, organization: data.organization, image: data.image });
            setEditing(null);
            await reload();
          }} />
      )}
    </div>
  );
}

/** Main Stage Management: the auditorium, the LED screen, rotation, access and the Elite Guest gallery. Super Admin only. */
export default function MainStageAdmin() {
  const { draft, set, save, busy, notice, changed } = useStageDraft();
  const guests = useFetch<AdminGuest[]>('/admin/main-stage/guests');
  if (!draft) return notice ? <Alert>{notice.text}</Alert> : <Spinner />;
  const list = guests.data ?? [];
  // The preview shows the draft settings with the guests the draft's publishing mode would show.
  const previewGuests = list.filter((g) => !g.draftBlock);

  return (
    <div>
      <PageHead title="Main Stage Management" />
      <div className="grid gap-6 2xl:grid-cols-[minmax(0,28rem)_minmax(0,1fr)]">
        <div className="glass space-y-5 p-5">
          <fieldset className="space-y-4">
            <legend className="mb-2 text-sm font-semibold uppercase tracking-wider text-soft">Section</legend>
            <Toggle label="Show the Main Stage on the homepage" checked={draft.enabled} onChange={(enabled) => set({ enabled })} />
            <Field label="Small heading"><input className="input" maxLength={60} value={draft.eyebrow} onChange={(e) => set({ eyebrow: e.target.value })} /></Field>
            <Field label="Main heading"><input className="input" maxLength={80} value={draft.heading} onChange={(e) => set({ heading: e.target.value })} /></Field>
            <BackgroundPicker value={draft.background} onChange={(background) => set({ background })} />
          </fieldset>

          <fieldset className="space-y-4 border-t border-line/60 pt-5">
            <legend className="mb-2 text-sm font-semibold uppercase tracking-wider text-soft">LED screen</legend>
            <p className="text-xs text-soft">The built-in photograph already shows “BEYOND 2027 / One Global Stage. Infinite Possibilities.” If you change the text, it is shown on the screen in its place.</p>
            <Field label="Screen title"><input className="input" maxLength={40} value={draft.screenTitle} onChange={(e) => set({ screenTitle: e.target.value })} /></Field>
            <Field label="Screen subtitle"><input className="input" maxLength={120} value={draft.screenSubtitle} onChange={(e) => set({ screenSubtitle: e.target.value })} /></Field>
          </fieldset>

          <fieldset className="space-y-4 border-t border-line/60 pt-5">
            <legend className="mb-2 text-sm font-semibold uppercase tracking-wider text-soft">Guest rotation</legend>
            <Toggle label="Rotate guests automatically" hint="Always pauses on hover, keyboard focus and for visitors who prefer reduced motion." checked={draft.autoRotate} onChange={(autoRotate) => set({ autoRotate })} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={`Speed: every ${draft.intervalSec} s`}>
                <input type="range" min={1.5} max={10} step={0.5} className="w-full accent-[#2057A6]" value={draft.intervalSec} disabled={!draft.autoRotate} onChange={(e) => set({ intervalSec: Number(e.target.value) })} />
              </Field>
              <Field label="Direction">
                <select className="input" value={draft.direction} disabled={!draft.autoRotate} onChange={(e) => set({ direction: e.target.value as StageSettings['direction'] })}>
                  <option value="rtl">Right to left</option><option value="ltr">Left to right</option>
                </select>
              </Field>
            </div>
            <Field label="New Elite Guests">
              <select className="input" value={draft.publishMode} onChange={(e) => set({ publishMode: e.target.value as StageSettings['publishMode'] })}>
                <option value="auto">Publish automatically</option><option value="manual">Wait for my approval</option>
              </select>
            </Field>
          </fieldset>

          <fieldset className="space-y-4 border-t border-line/60 pt-5">
            <legend className="mb-2 text-sm font-semibold uppercase tracking-wider text-soft">Access</legend>
            <Toggle label="Main Stage is open" hint="When closed, everyone who presses the button sees “Coming Soon”." checked={draft.open} onChange={(open) => set({ open })} />
            <Field label="Main Stage destination URL" hint="A page on this site (for example /virtual-rooms?tab=main) or a full https:// address. It is only given to ticket holders whose pass includes the Main Stage, and to Elite Guests.">
              <input className="input" value={draft.url} onChange={(e) => set({ url: e.target.value.trim() })} />
            </Field>
            <Field label="Button text"><input className="input" maxLength={40} value={draft.buttonText} onChange={(e) => set({ buttonText: e.target.value })} /></Field>
            <p className="text-xs text-soft">Which passes include the Main Stage is set in Ticket Management and Summit Experience &amp; Access Management.</p>
          </fieldset>

          <div className="space-y-3 border-t border-line/60 pt-5">
            {changed && <p className="text-xs font-semibold text-amber-700">You have changes that are not published yet.</p>}
            {notice && <Alert tone={notice.tone === 'success' ? 'success' : undefined}>{notice.text}</Alert>}
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn-ghost" disabled={busy} onClick={() => save(false)}>Save draft</button>
              <button type="button" className="btn-primary" disabled={busy} onClick={() => save(true)}>Publish</button>
              {draft.url && <a className="btn-sm" href={draft.url} target="_blank" rel="noopener noreferrer">Test link ↗</a>}
            </div>
          </div>
        </div>

        <div className="min-w-0">
          <p className="label">Preview {draft.enabled ? '(draft)' : '(hidden on the homepage)'}</p>
          <div className={`overflow-hidden rounded-2xl border border-line ${draft.enabled ? '' : 'opacity-50'}`}>
            <MainStageView preview stage={{ ...draft, guests: previewGuests }} />
          </div>
        </div>
      </div>

      <Async loading={guests.loading && !guests.data} error={guests.error} retry={guests.reload}>
        <GuestManager guests={list} reload={guests.reload} mode={draft.publishMode} />
      </Async>
    </div>
  );
}
