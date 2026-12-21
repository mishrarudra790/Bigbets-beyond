import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PageHead } from '../../components/admin';
import TicketCanvas, { Drawing, TicketFont, drawTicket } from '../../components/ticket/ticketCanvas';
import { download, pdfFromCanvas, ticketFileName } from '../../components/ticket/ticketFiles';
import type { TicketView } from '../../components/ticket/MyTicket';
import { Alert, Field, Spinner } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { api, assetUrl, errorMessage, get } from '../../services/api';

const TIERS = [['free', 'Free Entry'], ['main-stage', 'Main Stage'], ['exhibitor', 'Startup Exhibitor'], ['platinum', 'Premium Platinum'], ['diamond', 'Diamond Partner']] as const;
type Tier = (typeof TIERS)[number][0];
interface Style { label: string; colors: [string, string, string]; labelColor: string; font: TicketFont }
interface Settings { logo: string; dateText: string; supportPhone: string; website: string; tiers: Record<Tier, Style> }
type Preview = Drawing & { tier: Tier };

/** Saves the chosen logo as a PNG, which both the website and the emailed PDF can draw. */
async function uploadLogo(file: File) {
  const picture = await createImageBitmap(file);
  const scale = Math.min(1, 840 / picture.width, 240 / picture.height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(picture.width * scale);
  canvas.height = Math.round(picture.height * scale);
  canvas.getContext('2d')!.drawImage(picture, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('no file'))), 'image/png'));
  const form = new FormData();
  form.append('image', blob, 'logo.png');
  return (await api.post('/admin/lobby/image', form)).data.data.url as string;
}

function Design() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [defaults, setDefaults] = useState<Settings | null>(null);
  const [previews, setPreviews] = useState<Preview[]>([]);
  const [tier, setTier] = useState<Tier>('free');
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    get<{ settings: Settings; defaults: Settings; previews: Preview[] }>('/admin/ticket-design').then((d) => { setSettings(d.settings); setDefaults(d.defaults); setPreviews(d.previews); }, (e) => setError(errorMessage(e)));
  }, []);
  // The preview follows the form, shortly after typing stops.
  useEffect(() => {
    if (!settings) return;
    const id = window.setTimeout(() => {
      api.post('/admin/ticket-design/preview', settings).then((r) => { setPreviews(r.data.data.previews); setError(''); }, (e) => setError(errorMessage(e)));
    }, 500);
    return () => window.clearTimeout(id);
  }, [settings]);

  if (!settings) return error ? <Alert>{error}</Alert> : <Spinner />;
  const style = settings.tiers[tier];
  const set = (patch: Partial<Settings>) => { setNote(''); setSettings({ ...settings, ...patch }); };
  const setStyle = (patch: Partial<Style>) => set({ tiers: { ...settings.tiers, [tier]: { ...style, ...patch } } });
  const preview = previews.find((p) => p.tier === tier);

  async function save() {
    setBusy(true);
    setNote('');
    try {
      await api.put('/admin/ticket-design', settings);
      setError('');
      setNote('Saved. Every ticket now uses this design; ticket IDs and QR codes are unchanged.');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Ticket categories">
        {TIERS.map(([key, name]) => (
          <button key={key} type="button" role="tab" aria-selected={key === tier} onClick={() => setTier(key)} className={key === tier ? 'btn-primary shrink-0' : 'btn-ghost shrink-0'}>{name}</button>
        ))}
      </div>
      {preview && <div className="mx-auto max-w-[900px]"><TicketCanvas drawing={preview} label={`${style.label} preview`} /></div>}

      <section className="glass grid gap-4 p-5 md:grid-cols-2">
        <h2 className="font-semibold md:col-span-2">This category</h2>
        <Field label="Category text"><input className="input" maxLength={60} value={style.label} onChange={(e) => setStyle({ label: e.target.value })} /></Field>
        <Field label="Typography"><select className="input" value={style.font} onChange={(e) => setStyle({ font: e.target.value as TicketFont })}><option value="sans">Clean sans-serif</option><option value="serif">Classic serif</option><option value="mono">Typewriter</option></select></Field>
        <div className="flex flex-wrap items-end gap-4 md:col-span-2">
          {['Gradient start', 'Gradient middle', 'Gradient end'].map((name, i) => (
            <label key={name} className="text-sm"><span className="label">{name}</span><input type="color" className="h-11 w-20" value={style.colors[i]} onChange={(e) => setStyle({ colors: style.colors.map((c, j) => (j === i ? e.target.value : c)) as Style['colors'] })} /></label>
          ))}
          <label className="text-sm"><span className="label">Category text colour</span><input type="color" className="h-11 w-20" value={style.labelColor} onChange={(e) => setStyle({ labelColor: e.target.value })} /></label>
          {defaults && <button type="button" className="btn-sm" onClick={() => setStyle(defaults.tiers[tier])}>Reset this category</button>}
        </div>
      </section>

      <section className="glass grid gap-4 p-5 md:grid-cols-2">
        <h2 className="font-semibold md:col-span-2">All tickets</h2>
        <div className="md:col-span-2">
          <p className="label">BigBets.AI logo (white version, transparent background)</p>
          {settings.logo && <img src={assetUrl(settings.logo)} alt="Current ticket logo" className="mb-2 max-h-16 rounded-lg bg-[#141F38] p-2" />}
          <input type="file" accept="image/png,image/webp,image/jpeg" aria-label="Upload the BigBets.AI logo" className="block text-sm" onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadLogo(f).then((logo) => set({ logo }), (x) => setError(errorMessage(x))); }} />
          {settings.logo ? <button type="button" className="btn-sm mt-2" onClick={() => set({ logo: '' })}>Remove logo</button> : <p className="mt-1 text-xs text-soft">Until you upload it, the ticket shows “BigBets.AI” in white text.</p>}
        </div>
        <Field label="Event date on the ticket" hint="Empty = the date from Event Date & Time"><input className="input" maxLength={30} placeholder="30 JANUARY" value={settings.dateText} onChange={(e) => set({ dateText: e.target.value })} /></Field>
        <Field label="Support contact number" hint="Empty = not shown"><input className="input" maxLength={30} value={settings.supportPhone} onChange={(e) => set({ supportPhone: e.target.value })} /></Field>
        <Field label="Website"><input className="input" maxLength={60} value={settings.website} onChange={(e) => set({ website: e.target.value })} /></Field>
      </section>

      {error && <Alert>{error}</Alert>}
      {note && <Alert tone="success">{note}</Alert>}
      <button type="button" className="btn-primary" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save ticket design'}</button>
    </div>
  );
}

interface Attendee { _id: string; name: string; email: string; ticketCode: string; category: string; registrationStatus: string; ticketStatus: string }

/** Find a person's ticket to download it, send it again, or change its status. */
function FindTickets() {
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState<Attendee[] | null>(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const load = () => api.get('/admin/security/attendees', { params: { search, limit: 10 } }).then((r) => { setRows(r.data.data); setError(''); }, (e) => setError(errorMessage(e)));
  const run = async (task: () => Promise<string>) => {
    setNote(''); setError('');
    try { setNote(await task()); await load(); } catch (e) { setError(errorMessage(e)); }
  };
  async function file(a: Attendee, ext: 'png' | 'pdf') {
    const t = (await api.get(`/admin/tickets/${a._id}/design`)).data.data as TicketView;
    if (!t.ops) throw new Error(`This ticket is ${t.status}.`);
    const canvas = await drawTicket({ width: t.width, height: t.height, ops: t.ops });
    const blob = ext === 'pdf' ? await pdfFromCanvas(canvas) : await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('no file'))), 'image/png'));
    download(blob, ticketFileName(t.ticketId, ext));
    return 'Downloaded.';
  }
  const act = (a: Attendee, action: 'suspend' | 'revoke' | 'restore') => {
    if (action === 'revoke' && !window.confirm(`Revoke the ticket of ${a.name}?`)) return;
    run(async () => { await api.post(`/admin/security/attendees/${a._id}/action`, { action }); return `Ticket ${action === 'restore' ? 'activated' : action === 'suspend' ? 'suspended' : 'revoked'}.`; });
  };

  return (
    <section className="glass mt-8 p-5">
      <h2 className="font-semibold">Find a ticket</h2>
      <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); setNote(''); load(); }}>
        <input className="input" aria-label="Attendee name, email or ticket ID" placeholder="Name, email or ticket ID" value={search} onChange={(e) => setSearch(e.target.value)} />
        <button className="btn-primary shrink-0">Search</button>
      </form>
      {error && <div className="mt-3"><Alert>{error}</Alert></div>}
      {note && <div className="mt-3"><Alert tone="success">{note}</Alert></div>}
      {rows && !rows.length && <p className="mt-3 text-sm text-soft">No tickets match.</p>}
      <ul className="mt-3 space-y-2">
        {rows?.map((a) => {
          const issued = a.registrationStatus === 'approved' && Boolean(a.ticketCode);
          return (
            <li key={a._id} className="rounded-xl border border-line/70 bg-slate2 p-3 text-sm">
              <p className="font-semibold">{a.name} <span className="font-normal text-soft">· {a.email}</span></p>
              <p className="break-all text-xs text-soft">{a.ticketCode || 'No ticket yet'} · {a.category} · {issued ? a.ticketStatus : a.registrationStatus}</p>
              {issued && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {a.ticketStatus === 'active' && (
                    <>
                      <button type="button" className="btn-sm" onClick={() => run(() => file(a, 'png'))}>PNG</button>
                      <button type="button" className="btn-sm" onClick={() => run(() => file(a, 'pdf'))}>PDF</button>
                      <button type="button" className="btn-sm" onClick={() => run(async () => { await api.post(`/admin/tickets/${a._id}/resend`); return `Ticket email sent to ${a.email}.`; })}>Resend email</button>
                      <button type="button" className="btn-sm" onClick={() => act(a, 'suspend')}>Suspend</button>
                    </>
                  )}
                  {a.ticketStatus !== 'active' && <button type="button" className="btn-sm" onClick={() => act(a, 'restore')}>Activate</button>}
                  {a.ticketStatus !== 'revoked' && <button type="button" className="btn-sm" onClick={() => act(a, 'revoke')}>Revoke</button>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export default function TicketDesign() {
  const { user } = useAuth();
  return (
    <>
      <PageHead title="Ticket Design & Templates"><Link to="/admin/dashboard/tickets" className="btn-sm">Prices &amp; access permissions</Link></PageHead>
      {user?.role === 'superadmin' ? <Design /> : <p className="glass p-5 text-sm text-soft">Only the Super Admin can change the ticket design.</p>}
      <FindTickets />
    </>
  );
}
