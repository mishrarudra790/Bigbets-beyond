import { FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { DataTable, EntityForm, FieldDef, PageHead } from '../../components/admin';
import { Pass, price, SaleStatus, STATUS_TEXT, STYLE, Tier } from '../../components/passes';
import { Alert, Badge, Field, Spinner } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useFetch } from '../../hooks/useFetch';
import { api, errorMessage } from '../../services/api';
import { dateTime, fromZoneInput, toZoneInput } from '../../utils/format';

type AdminPass = Pass & {
  private: boolean; capacity: number; available: number; bookingDeadline: string; sections: string[]; liveStatus: SaleStatus; currentPrice: number;
  offer: { type: string; value: number; label: string; startsAt: string | null; endsAt: string | null };
};
const AREAS = [['stage', 'Main Stage'], ['qa', 'Live Expert Q&A'], ['experts', 'Guest & Investor Interaction'], ['startups', 'Startup Fair'], ['networking', 'Global Networking'], ['awards', 'Awards & Prize Distribution']].map(([value, label]) => ({ value, label }));
const SECTIONS: Record<Tier, string> = { free: 'Free Entry Registrations', 'main-stage': 'Main Stage Bookings', exhibitor: 'Startup Exhibitor Pass', platinum: 'Premium Platinum Pass', diamond: 'Diamond Partner Pass' };

/** Five independent sections, one per pass. */
export default function PassTickets() {
  const { user } = useAuth();
  const list = useFetch<{ paymentsOpen: boolean; passes: AdminPass[] }>('/admin/passes');
  const [tier, setTier] = useState<Tier>('free');
  if (!list.data) return list.error ? <Alert>{list.error}</Alert> : <Spinner />;
  const pass = list.data.passes.find((p) => p.tier === tier)!;
  const owner = user?.role === 'superadmin';

  return (
    <>
      <PageHead title="Ticket Management"><Link to="/admin/dashboard/tickets/other" className="btn-sm">Older tickets</Link></PageHead>
      {!list.data.paymentsOpen && <div className="mb-4"><Alert>Paid entry is stopped: nobody can buy or upgrade to a paid pass. To start it, turn on Paid registration under Legal &amp; consent and make sure the PayU keys are set.</Alert></div>}
      <div className="mb-6 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Passes">
        {list.data.passes.map((p) => (
          <button key={p.tier} type="button" role="tab" aria-selected={p.tier === tier} onClick={() => setTier(p.tier)}
            className={`shrink-0 rounded-xl px-4 py-2 text-left text-sm font-semibold ${p.tier === tier ? STYLE[p.tier].band : `border ${STYLE[p.tier].border} text-soft`}`}>
            {SECTIONS[p.tier]}
            <span className="block text-xs font-normal">{price(p.currentPrice)} · {p.capacity - p.available} of {p.capacity} seats</span>
            <span className="block text-xs font-normal">{STATUS_TEXT[p.liveStatus]}</span>
          </button>
        ))}
      </div>

      <div key={tier} className="space-y-6">
        <div className="space-y-6">
          {owner && <Settings pass={pass} onSaved={list.refresh} />}
          {pass.private && (owner ? <Invitations pass={pass} /> : <p className="glass h-fit p-5 text-sm text-soft">Only the Super Admin can see and create invitation links.</p>)}
        </div>
        <Registrations pass={pass} />
        {owner && <History key={JSON.stringify(pass)} tier={pass.tier} />}
      </div>
    </>
  );
}

function Settings({ pass, onSaved }: { pass: AdminPass; onSaved: () => Promise<unknown> }) {
  const [saved, setSaved] = useState(false);
  const fields: FieldDef[] = [
    { name: 'name', label: 'Ticket name', required: true },
    { name: 'description', label: 'Description', type: 'textarea', rows: 2 },
    { name: 'status', label: 'Booking status', type: 'select', options: Object.entries(STATUS_TEXT).map(([value, label]) => ({ value, label })) },
    { name: 'opensAt', label: 'Booking opens (empty = now)', type: 'datetime' },
    { name: 'bookingDeadline', label: 'Booking closes', type: 'datetime', required: true },
    { name: 'price', label: 'Regular price (INR)', type: 'number', min: 0, step: 0.01, required: true },
    { name: 'offerType', label: 'Discount or early-bird offer', type: 'select', options: [
      { value: 'none', label: 'No offer' }, { value: 'percent', label: 'Percentage off' }, { value: 'fixed', label: 'Fixed amount off (INR)' }, { value: 'price', label: 'Set offer price (INR)' },
    ] },
    { name: 'offerValue', label: 'Offer value: percent, amount off or offer price', type: 'number', min: 0, step: 0.01 },
    { name: 'offerLabel', label: 'Offer name shown to buyers', hint: 'For example: Early bird' },
    { name: 'startsAt', label: 'Offer starts (empty = now)', type: 'datetime' },
    { name: 'endsAt', label: 'Offer ends (empty = no end)', type: 'datetime' },
    { name: 'capacity', label: 'Maximum tickets', type: 'number', min: 0, required: true, hint: `${pass.capacity - pass.available} booked, ${pass.available} left` },
    { name: 'benefits', label: 'Ticket benefits (one per line)', type: 'lines', rows: 6 },
    { name: 'sections', label: 'Access permissions', type: 'multiselect', options: AREAS },
  ];
  const source = { ...pass, offerType: pass.offer.type, offerValue: pass.offer.value, offerLabel: pass.offer.label, startsAt: pass.offer.startsAt, endsAt: pass.offer.endsAt };
  return (
    <section className="glass p-5 md:[&_form]:grid md:[&_form]:grid-cols-2 md:[&_form]:items-start md:[&_form]:gap-4 md:[&_form>*]:!mt-0 md:[&_form>button]:col-span-2">
      <h2 className="font-semibold">Pricing, availability and access</h2>
      <p className="mb-4 mt-1 text-sm text-soft">Buyers pay <strong className="text-ice">{price(pass.currentPrice)}</strong> now. Changes apply at once; paid bookings keep their amount.</p>
      <EntityForm fields={fields} source={source} submitLabel="Save ticket" onSubmit={async ({ offerType, offerValue, offerLabel, startsAt, endsAt, ...data }) => {
        setSaved(false);
        await api.put(`/admin/passes/${pass.tier}`, { ...data, offer: { type: offerType, value: offerValue || 0, label: offerLabel, startsAt, endsAt } });
        await onSaved();
        setSaved(true);
      }} />
      {saved && <div className="mt-3"><Alert tone="success">Saved. The booking pages now show this.</Alert></div>}
    </section>
  );
}

interface Entry { _id: string; at: string; by: string; action: string; detail?: Record<string, any> }
const ACTIONS: Record<string, string> = { 'pass.update': 'Ticket changed', 'pass.invite': 'Invitation created', 'pass.invite_update': 'Invitation changed' };
const FIELDS: Record<string, string> = { name: 'Name', description: 'Description', price: 'Regular price', currentPrice: 'Price buyers pay', offer: 'Offer', status: 'Booking status', opensAt: 'Opens', bookingDeadline: 'Closes', capacity: 'Maximum tickets', benefits: 'Benefits', sections: 'Access', email: 'Email', active: 'Active', expiresAt: 'Expires' };
function shown(v: any): string {
  if (v === null || v === undefined || v === '') return '—';
  if (Array.isArray(v)) return v.map(shown).join(', ') || '—';
  if (typeof v === 'object') {
    if (v.type === 'none') return 'No offer';
    const amount = v.type === 'percent' ? `${v.value}% off` : v.type === 'fixed' ? `${price(v.value)} off` : `offer price ${price(v.value)}`;
    return [v.label, amount, v.startsAt && `from ${dateTime(v.startsAt)}`, v.endsAt && `until ${dateTime(v.endsAt)}`].filter(Boolean).join(' · ');
  }
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (/^\d{4}-\d\d-\d\dT/.test(String(v))) return dateTime(String(v));
  return STATUS_TEXT[v as SaleStatus] ?? String(v);
}

function History({ tier }: { tier: Tier }) {
  const list = useFetch<Entry[]>(`/admin/passes/${tier}/history`);
  return (
    <details className="glass p-5">
      <summary className="cursor-pointer font-semibold">Change history</summary>
      {list.error && <div className="mt-3"><Alert>{list.error}</Alert></div>}
      {list.data?.length === 0 && <p className="mt-3 text-sm text-soft">No changes yet.</p>}
      <ul className="mt-3 space-y-3 text-sm">
        {list.data?.map((e) => (
          <li key={e._id} className="border-t border-line/60 pt-3">
            <p className="font-medium">{ACTIONS[e.action] ?? e.action} <span className="font-normal text-soft">· {e.by} · {dateTime(e.at)}</span></p>
            {Object.entries(e.detail ?? {}).map(([field, v]) => (
              <p key={field} className="break-words text-xs text-soft">{FIELDS[field] ?? field}: {v && typeof v === 'object' && 'to' in v ? `${shown(v.from)} → ${shown(v.to)}` : shown(v)}</p>
            ))}
          </li>
        ))}
      </ul>
    </details>
  );
}

interface Invite {
  _id: string; email: string; name: string; phone: string; price: number | null; active: boolean; expiresAt: string | null; link: string;
  registration: { fullName: string; status: string; payment?: string } | null;
}
const twoWeeks = () => toZoneInput(new Date(Date.now() + 14 * 86400000).toISOString());

function Invitations({ pass }: { pass: AdminPass }) {
  const base = `/admin/passes/${pass.tier}/invites`;
  const invites = useFetch<Invite[]>(base);
  const [form, setForm] = useState(() => ({ name: '', email: '', phone: '', price: '', expiresAt: twoWeeks(), sendEmail: false }));
  const [note, setNote] = useState('');
  const set = (name: string, value: unknown) => setForm((f) => ({ ...f, [name]: value }));

  async function run(action: () => Promise<string>) {
    setNote('');
    try {
      setNote(await action());
      await invites.refresh();
    } catch (e) {
      setNote(errorMessage(e));
    }
  }
  function create(e: FormEvent) {
    e.preventDefault();
    run(async () => {
      const { mail, link } = (await api.post(base, { ...form, expiresAt: fromZoneInput(form.expiresAt) })).data.data;
      setForm({ name: '', email: '', phone: '', price: '', expiresAt: twoWeeks(), sendEmail: false });
      await navigator.clipboard.writeText(link).catch(() => {});
      return mail === 'sent' ? 'Invitation created and emailed.' : mail ? 'Created, but the email could not be sent. Copy the link below.' : 'Invitation link generated. Copy it below.';
    });
  }
  const copy = (link: string) => navigator.clipboard.writeText(link).then(() => setNote('Link copied.'), () => window.prompt('Copy this link', link));
  const whatsapp = (i: Invite) => `https://wa.me/${i.phone.replace(/\D/g, '')}?text=${encodeURIComponent(`Hello ${i.name || ''}, here is your private invitation for the ${pass.name} at the BEYOND summit: ${i.link}`)}`;

  return (
    <section className="glass h-fit space-y-4 p-5">
      <div>
        <h2 className="font-semibold">Invitations</h2>
        <p className="mt-1 text-sm text-soft">Each link books one pass. Add an email to allow only that person to use it.</p>
      </div>
      <form onSubmit={create} className="grid gap-3 sm:grid-cols-2">
        <Field label="Name (optional)"><input className="input" maxLength={100} value={form.name} onChange={(e) => set('name', e.target.value)} /></Field>
        <Field label="Email (optional)"><input type="email" className="input" value={form.email} onChange={(e) => set('email', e.target.value)} /></Field>
        <Field label="WhatsApp number (optional)" hint="With country code"><input type="tel" className="input" value={form.phone} onChange={(e) => set('phone', e.target.value)} /></Field>
        <Field label="Expires"><input type="datetime-local" className="input" value={form.expiresAt} onChange={(e) => set('expiresAt', e.target.value)} /></Field>
        <div className="sm:col-span-2"><Field label="Special price for this invitation (optional)" hint={`Empty = the ticket price, now ${price(pass.currentPrice)}`}><input type="number" min={0} step="0.01" className="input" value={form.price} onChange={(e) => set('price', e.target.value)} /></Field></div>
        <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" className="h-4 w-4 accent-[#2057A6]" checked={form.sendEmail} onChange={(e) => set('sendEmail', e.target.checked)} />Send the invitation by email now</label>
        <button className="btn-primary sm:col-span-2">Generate invitation link</button>
      </form>
      {note && <p role="status" className="text-sm text-neon">{note}</p>}
      {invites.error && <Alert>{invites.error}</Alert>}
      {invites.data?.length === 0 && <p className="text-sm text-soft">No invitations yet.</p>}
      <ul className="space-y-2">
        {invites.data?.map((i) => {
          const expired = Boolean(i.expiresAt && new Date(i.expiresAt) < new Date());
          return (
            <li key={i._id} className="rounded-lg border border-line/60 p-3 text-sm">
              <p className="break-all font-medium">{[i.name, i.email].filter(Boolean).join(' · ') || 'Anyone with the link'}</p>
              <p className="text-xs text-soft">
                {!i.active ? 'Deactivated' : expired ? 'Expired' : 'Active'}
                {i.price !== null && ` · Special price ${price(i.price)}`}
                {i.registration ? ` · Booked by ${i.registration.fullName} · payment ${i.registration.payment ?? '—'}` : ' · Not used yet'}
              </p>
              <input className="input mt-2 !py-1 text-xs" readOnly aria-label="Invitation link" value={i.link} onFocus={(e) => e.target.select()} />
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button type="button" className="btn-sm" onClick={() => copy(i.link)}>Copy link</button>
                <button type="button" className="btn-sm" disabled={!i.email} onClick={() => run(async () => ((await api.post(`${base}/${i._id}/send`)).data.data.mail === 'sent' ? 'Invitation emailed.' : 'The email could not be sent. Copy the link instead.'))}>Email</button>
                <a className="btn-sm" href={whatsapp(i)} target="_blank" rel="noopener noreferrer">WhatsApp ↗</a>
                <button type="button" className="btn-sm" onClick={() => run(async () => { await api.patch(`${base}/${i._id}`, { active: !i.active }); return i.active ? 'Deactivated.' : 'Activated.'; })}>{i.active ? 'Deactivate' : 'Activate'}</button>
                <label className="flex items-center gap-2 text-xs text-soft">Expires
                  <input type="datetime-local" className="input !w-auto !py-1 text-xs" defaultValue={toZoneInput(i.expiresAt ?? undefined)} onBlur={(e) => e.target.value !== toZoneInput(i.expiresAt ?? undefined) && run(async () => { await api.patch(`${base}/${i._id}`, { expiresAt: fromZoneInput(e.target.value) }); return 'Expiry saved.'; })} />
                </label>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

interface Reg {
  _id: string; registrationId: string; fullName: string; email: string; mobile: string; organization: string; designation: string;
  companyWebsite?: string; linkedin: string; registrationStatus: string; createdAt: string; payment?: { status: string; amount: number; transactionId: string };
  quotes?: { txnid: string; amount: number; paidAt?: string }[];
}

function Registrations({ pass }: { pass: AdminPass }) {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const list = useFetch<Reg[]>('/registrations', { ticketId: pass._id, page, limit: 20, ...(status ? { status } : {}) });
  const link = (href: string, text: string) => <a href={href} target="_blank" rel="noopener noreferrer" className="block break-all text-xs text-neon">{text}</a>;
  return (
    <section>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="font-semibold">Registrations and payments ({list.meta?.total ?? 0})</h2>
        <div className="flex gap-2">
          <select className="input !w-auto !py-1 text-sm" aria-label="Booking status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
            <option value="">All bookings</option>
            <option value="approved">Confirmed</option>
            <option value="pending">Awaiting payment</option>
            <option value="rejected">Rejected</option>
          </select>
          <button type="button" className="btn-sm" onClick={list.reload}>Refresh</button>
        </div>
      </div>
      {list.error && <Alert>{list.error}</Alert>}
      <DataTable
        columns={['Attendee', 'Company', 'Status', 'Payment', 'Registered']}
        empty="No registrations yet."
        rows={(list.data ?? []).map((r) => ({
          key: r._id,
          cells: [
            <span>{r.fullName}<span className="block break-all text-xs text-soft">{r.email}</span><span className="block text-xs text-soft">{r.mobile}</span></span>,
            <span>{r.organization}<span className="block text-xs text-soft">{r.designation}</span>{r.companyWebsite && link(r.companyWebsite, 'Website ↗')}{r.linkedin && link(r.linkedin, 'LinkedIn ↗')}</span>,
            <Badge value={r.registrationStatus} />,
            r.payment && r.payment.status !== 'not_required' ? <span>{price(r.payment.amount)} <Badge value={r.payment.status} /><span className="block break-all text-xs text-soft">{r.payment.transactionId}</span>
              {r.quotes?.filter((q) => q.paidAt && q.txnid !== r.payment!.transactionId).map((q) => <span key={q.txnid} className="block text-xs text-soft">Also paid {price(q.amount)} on {dateTime(q.paidAt!)}</span>)}</span> : <span className="text-soft">Free</span>,
            <span className="text-xs">{dateTime(r.createdAt)}</span>,
          ],
        }))}
      />
      {(list.meta?.pages ?? 1) > 1 && (
        <div className="mt-3 flex items-center justify-center gap-3 text-sm">
          <button type="button" className="btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
          Page {page} of {list.meta.pages}
          <button type="button" className="btn-sm" disabled={page >= list.meta.pages} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      )}
    </section>
  );
}
