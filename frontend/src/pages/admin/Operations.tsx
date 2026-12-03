import { useState } from 'react';
import { DataTable, FieldDef, FormModal, PageHead, Pager } from '../../components/admin';
import { Alert, Async, Badge } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useFetch } from '../../hooks/useFetch';
import { api, errorMessage } from '../../services/api';
import { dateTime, money } from '../../utils/format';

interface Payment {
  _id: string; provider: string; orderId: string; paymentId?: string; amount: number; refundedAmount: number; currency: string;
  status: string; createdAt: string; registrationId: { registrationId: string; fullName: string; paymentStatus: string } | null;
}

async function download(type: string, format: 'csv' | 'xlsx') {
  const res = await api.get('/admin/reports', { params: { type, format }, responseType: 'blob' });
  const url = URL.createObjectURL(res.data);
  const a = document.createElement('a');
  a.href = url;
  a.download = /filename="(.+?)"/.exec(res.headers['content-disposition'] ?? '')?.[1] ?? `${type}.${format}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const ExportButtons = ({ type, onError }: { type: string; onError: (m: string) => void }) => (
  <>
    {(['csv', 'xlsx'] as const).map((f) => (
      <button key={f} className="btn-sm" onClick={() => download(type, f).catch((e) => onError(errorMessage(e)))}>{f === 'csv' ? 'CSV' : 'Excel'}</button>
    ))}
  </>
);

export function PaymentsAdmin() {
  const { can } = useAuth();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const list = useFetch<Payment[]>('/payments', { page, ...(status ? { status } : {}) });
  const [refunding, setRefunding] = useState<Payment | null>(null);
  const [error, setError] = useState('');

  return (
    <>
      <PageHead title="Payments"><ExportButtons type="payments" onError={setError} /></PageHead>
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}
      <select aria-label="Payment status" className="input mb-4 sm:max-w-xs" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
        <option value="">Status: all</option>
        {['created', 'successful', 'failed', 'refund_due', 'partially_refunded', 'refunded'].map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}
      </select>
      <Async loading={list.loading} error={list.error} retry={list.reload} empty={list.data ? false : undefined}>
        <DataTable
          columns={['Booking', 'Transaction', 'Amount', 'Provider', 'Status', 'Actions']}
          rows={(list.data ?? []).map((p) => ({
            key: p._id,
            cells: [
              <span>{p.registrationId?.fullName ?? '—'}<span className="block text-xs text-white/45">{p.registrationId?.registrationId}</span></span>,
              <span className="break-all text-xs">{p.paymentId ?? p.orderId}<span className="block text-white/45">{dateTime(p.createdAt)}</span></span>,
              <span>{money(p.amount, p.currency)}{p.refundedAmount > 0 && <span className="block text-xs text-white/45">refunded {money(p.refundedAmount, p.currency)}</span>}</span>,
              <span className="capitalize">{p.provider}</span>,
              <span><Badge value={p.status} />{p.registrationId?.paymentStatus === 'refund_due' && p.status === 'successful' && <span className="mt-1 block"><Badge value="refund_due" /></span>}</span>,
              can('finance') && ['successful', 'refund_due', 'partially_refunded'].includes(p.status) ? <button className="btn-sm" onClick={() => setRefunding(p)}>Refund</button> : null,
            ],
          }))}
          empty="No transactions yet."
        />
        <Pager page={page} pages={list.meta?.pages ?? 1} onPage={setPage} />
      </Async>
      {refunding && (
        <FormModal
          title={`Refund ${refunding.registrationId?.fullName ?? ''}`}
          fields={[{ name: 'amount', label: `Amount in ${refunding.currency}`, type: 'number', min: 0.01, step: 0.01, required: true, hint: 'A full refund cancels the booking and releases the seat. This cannot be undone.' }]}
          source={{ amount: +(refunding.amount - refunding.refundedAmount).toFixed(2) }}
          submitLabel="Issue refund"
          onClose={() => setRefunding(null)}
          onSubmit={async (data) => {
            await api.post(`/payments/${refunding._id}/refund`, { amount: Number(data.amount) });
            setRefunding(null);
            await list.reload();
          }}
        />
      )}
    </>
  );
}

export function Reports() {
  const [error, setError] = useState('');
  const countries = useFetch<{ rows: [string, number][] }>('/admin/reports', { type: 'countries' });
  const rooms = useFetch<{ rows: [string, number, number][] }>('/admin/reports', { type: 'rooms' });
  return (
    <>
      <PageHead title="Reports" />
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}
      <div className="grid gap-4 sm:grid-cols-2">
        {[['registrations', 'Registrations export'], ['payments', 'Payment report']].map(([type, title]) => (
          <div key={type} className="glass flex items-center justify-between gap-3 p-5">
            <span className="font-semibold">{title}</span>
            <span className="flex gap-2"><ExportButtons type={type} onError={setError} /></span>
          </div>
        ))}
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section>
          <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">Country-wise registrations</h2><span className="flex gap-2"><ExportButtons type="countries" onError={setError} /></span></div>
          <Async loading={countries.loading} error={countries.error} empty={countries.data ? false : undefined}>
            <DataTable columns={['Country', 'Registrations']} rows={(countries.data?.rows ?? []).map(([c, n]) => ({ key: c, cells: [c, n] }))} />
          </Async>
        </section>
        <section>
          <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">Room-wise participants</h2><span className="flex gap-2"><ExportButtons type="rooms" onError={setError} /></span></div>
          <Async loading={rooms.loading} error={rooms.error} empty={rooms.data ? false : undefined}>
            <DataTable columns={['Room', 'Participants', 'Capacity']} rows={(rooms.data?.rows ?? []).map(([r, n, c]) => ({ key: r, cells: [r, n, c] }))} />
          </Async>
        </section>
      </div>
    </>
  );
}

interface Activity {
  audits: { _id: string; adminEmail: string; action: string; target: string; createdAt: string }[];
  emails: { _id: string; to: string; type: string; status: string; createdAt: string }[];
  messages: { _id: string; name: string; email: string; subject: string; message: string; createdAt: string }[];
}

export function ActivityAdmin() {
  const { can } = useAuth();
  const { data, loading, error, reload } = useFetch<Activity>('/admin/activity');
  const [tab, setTab] = useState<'emails' | 'messages' | 'audits'>('emails');
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [addingAdmin, setAddingAdmin] = useState(false);

  const broadcast = async (type: string, name: string) => {
    if (!window.confirm(`Email ${name} to every confirmed participant now?`)) return;
    try {
      const res = await api.post('/admin/broadcast', { type });
      setNotice({ tone: 'success', text: `Sending ${name} to ${res.data.data.count} participants.` });
    } catch (e) {
      setNotice({ tone: 'error', text: errorMessage(e) });
    }
  };

  const adminFields: FieldDef[] = [
    { name: 'name', label: 'Name', required: true },
    { name: 'email', label: 'Email', type: 'email', required: true },
    { name: 'password', label: 'Temporary password (10+ characters)', type: 'password', required: true },
    { name: 'role', label: 'Role', type: 'select', options: ['viewer', 'manager', 'finance', 'superadmin'].map((r) => ({ value: r, label: r })) },
  ];

  return (
    <>
      <PageHead title="Activity & Email">
        {can('manager') && <button className="btn-sm" onClick={() => broadcast('joining_instructions', 'joining instructions')}>Send joining instructions</button>}
        {can('manager') && <button className="btn-sm" onClick={() => broadcast('event_reminder', 'the event reminder')}>Send reminder</button>}
        {can('superadmin') && <button className="btn-sm" onClick={() => setAddingAdmin(true)}>Add admin user</button>}
        <button className="btn-sm" onClick={reload}>Refresh</button>
      </PageHead>
      {notice && <div className="mb-4"><Alert tone={notice.tone}>{notice.text}</Alert></div>}
      <div className="mb-4 flex flex-wrap gap-2">
        {([['emails', 'Email log'], ['messages', 'Contact messages'], ['audits', 'Audit log']] as const).map(([key, name]) => (
          <button key={key} className={`btn-sm ${tab === key ? '!border-gold !text-gold' : ''}`} onClick={() => setTab(key)}>{name}</button>
        ))}
      </div>
      <Async loading={loading} error={error} retry={reload} empty={data ? false : undefined}>
        {tab === 'emails' && <DataTable columns={['When', 'Recipient', 'Type', 'Status']} rows={(data?.emails ?? []).map((m) => ({ key: m._id, cells: [dateTime(m.createdAt), <span className="break-all">{m.to}</span>, m.type.replace(/_/g, ' '), <Badge value={m.status} />] }))} />}
        {tab === 'messages' && <DataTable columns={['When', 'From', 'Subject', 'Message']} rows={(data?.messages ?? []).map((m) => ({ key: m._id, cells: [dateTime(m.createdAt), <span>{m.name}<a className="block break-all text-xs text-gold" href={`mailto:${m.email}`}>{m.email}</a></span>, m.subject, <span className="whitespace-pre-line">{m.message}</span>] }))} />}
        {tab === 'audits' && <DataTable columns={['When', 'Admin', 'Action', 'Target']} rows={(data?.audits ?? []).map((a) => ({ key: a._id, cells: [dateTime(a.createdAt), <span className="break-all">{a.adminEmail}</span>, a.action, <span className="break-all text-xs">{a.target}</span>] }))} />}
      </Async>
      {addingAdmin && (
        <FormModal title="Add admin user" fields={adminFields} source={{ role: 'viewer' }} onClose={() => setAddingAdmin(false)}
          onSubmit={async (d) => { await api.post('/admin/users', d); setAddingAdmin(false); setNotice({ tone: 'success', text: 'Admin user created.' }); await reload(); }} />
      )}
    </>
  );
}
