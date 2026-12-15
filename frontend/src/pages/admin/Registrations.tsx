import { useEffect, useState } from 'react';
import { DataTable, PageHead, Pager } from '../../components/admin';
import { Alert, Async, Badge, Modal } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useFetch } from '../../hooks/useFetch';
import { api, errorMessage } from '../../services/api';
import type { Room, Ticket } from '../../types';
import { dateTime } from '../../utils/format';

interface Reg {
  _id: string; registrationId: string; fullName: string; email: string; mobile: string; country: string; organization: string;
  designation: string; linkedin: string; category: string; ticketId: { _id: string; name: string } | null; roomId: { _id: string; name: string } | null;
  registrationStatus: string; createdAt: string;
  payment?: { status: string; amount: number; transactionId: string; gatewayPaymentId: string; method: string; paidAt?: string };
}

export default function Registrations() {
  const { can } = useAuth();
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState({ search: '', country: '', ticketId: '', status: '', page: 1 });
  const params = Object.fromEntries(Object.entries(query).filter(([, v]) => v));
  const list = useFetch<Reg[]>('/registrations', params);
  const tickets = useFetch<Ticket[]>('/tickets');
  const rooms = useFetch<Room[]>('/rooms');
  const [selected, setSelected] = useState<Reg | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setQuery((q) => (q.search === search ? q : { ...q, search, page: 1 })), 300);
    return () => clearTimeout(t);
  }, [search]);

  async function act(job: () => Promise<{ data: { data: Reg } }>) {
    setBusy(true);
    setError('');
    try {
      const updated = (await job()).data.data;
      await Promise.all([list.reload(), rooms.reload()]);
      setSelected((s) => {
        if (!s) return s;
        const room = rooms.data?.find((r) => r._id === String(updated.roomId));
        return { ...s, registrationStatus: updated.registrationStatus, roomId: room ? { _id: room._id, name: room.name } : null };
      });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const setStatus = (r: Reg, status: 'approved' | 'rejected') => {
    if (status === 'rejected' && !window.confirm(`Reject ${r.fullName}? Their seat and room will be released and they will be emailed.`)) return;
    act(() => api.patch(`/registrations/${r._id}/status`, { status }));
  };
  const assign = (r: Reg, roomId: string) => {
    if (roomId) act(() => api.post(`/rooms/${roomId}/assign`, { registrationId: r._id }));
    else if (r.roomId) act(() => api.post(`/rooms/${r.roomId!._id}/assign`, { registrationId: r._id, remove: true }));
  };

  const actions = (r: Reg) =>
    can('manager') && ['pending', 'approved', 'rejected'].includes(r.registrationStatus) ? (
      <>
        {r.registrationStatus !== 'approved' && <button className="btn-sm" disabled={busy} onClick={() => setStatus(r, 'approved')}>Approve</button>}
        {r.registrationStatus !== 'rejected' && <button className="btn-sm" disabled={busy} onClick={() => setStatus(r, 'rejected')}>Reject</button>}
      </>
    ) : null;

  const filter = (name: 'country' | 'ticketId' | 'status', label: string, options: [string, string][]) => (
    <select aria-label={label} className="input" value={query[name]} onChange={(e) => setQuery({ ...query, [name]: e.target.value, page: 1 })}>
      <option value="">{label}: all</option>
      {options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
    </select>
  );

  return (
    <>
      <PageHead title="Registrations"><button className="btn-sm" onClick={list.reload}>Refresh</button></PageHead>
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <input className="input" type="search" aria-label="Search" placeholder="Search name, email or ID" value={search} onChange={(e) => setSearch(e.target.value)} />
        {filter('country', 'Country', (list.meta?.countries ?? []).map((c: string) => [c, c]))}
        {filter('ticketId', 'Ticket', (tickets.data ?? []).map((t) => [t._id, t.name]))}
        {filter('status', 'Status', ['pending', 'approved', 'rejected', 'cancelled'].map((s) => [s, s]))}
      </div>
      {error && !selected && <div className="mb-4"><Alert>{error}</Alert></div>}
      <Async loading={list.loading} error={list.error} retry={list.reload} empty={list.data ? false : undefined}>
        <p className="mb-2 text-sm text-white/50">{list.meta?.total ?? 0} registrations</p>
        <DataTable
          columns={['Participant', 'Country', 'Ticket', 'Status', 'Payment', 'Room', 'Actions']}
          rows={(list.data ?? []).map((r) => ({
            key: r._id,
            cells: [
              <button className="text-left hover:text-neon md:text-left" onClick={() => { setError(''); setSelected(r); }}>
                <span className="block font-medium underline decoration-white/20">{r.fullName}</span>
                <span className="block break-all text-xs text-white/50">{r.email}</span>
              </button>,
              r.country,
              r.ticketId?.name ?? '—',
              <Badge value={r.registrationStatus} />,
              r.payment && r.payment.status !== 'not_required' ? <span>{r.payment.status}<span className="block text-xs text-white/50">₹{r.payment.amount}</span></span> : '—',
              r.roomId?.name ?? '—',
              <div className="flex flex-wrap justify-end gap-2 md:justify-start">{actions(r)}</div>,
            ],
          }))}
          empty="No registrations match."
        />
        <Pager page={query.page} pages={list.meta?.pages ?? 1} onPage={(page) => setQuery({ ...query, page })} />
      </Async>

      {selected && (
        <Modal title={selected.fullName} onClose={() => setSelected(null)}>
          <dl className="grid grid-cols-[8rem_1fr] gap-y-2 text-sm">
            {[
              ['Registration ID', selected.registrationId], ['Email', selected.email], ['Mobile', selected.mobile], ['Country', selected.country],
              ['Organization', selected.organization], ['Designation', selected.designation], ['Category', selected.category],
              ['Ticket', selected.ticketId?.name ?? '—'], ['Registered', dateTime(selected.createdAt)],
            ].map(([k, v]) => (
              <div key={k} className="contents"><dt className="text-white/45">{k}</dt><dd className="break-all">{v}</dd></div>
            ))}
            <dt className="text-white/45">LinkedIn</dt>
            <dd>{selected.linkedin ? <a className="break-all text-neon underline" href={selected.linkedin} target="_blank" rel="noopener noreferrer">{selected.linkedin}</a> : '—'}</dd>
            <dt className="text-white/45">Status</dt><dd><Badge value={selected.registrationStatus} /></dd>
            {selected.payment && selected.payment.status !== 'not_required' && <>
              <dt className="text-white/45">Payment</dt><dd>{selected.payment.status} · ₹{selected.payment.amount}{selected.payment.method ? ` · ${selected.payment.method}` : ''}</dd>
              <dt className="text-white/45">PayU IDs</dt><dd className="break-all">{selected.payment.transactionId || '—'} / {selected.payment.gatewayPaymentId || '—'}</dd>
            </>}
          </dl>
          {can('manager') && selected.registrationStatus === 'approved' && (
            <label className="mt-5 block">
              <span className="label">Assigned room</span>
              <select className="input" disabled={busy} value={selected.roomId?._id ?? ''} onChange={(e) => assign(selected, e.target.value)}>
                <option value="">Not assigned</option>
                {rooms.data?.map((r) => (
                  <option key={r._id} value={r._id} disabled={!r.availableSeats && r._id !== selected.roomId?._id}>{r.name} ({r.occupancy}/{r.capacity})</option>
                ))}
              </select>
            </label>
          )}
          {error && <div className="mt-4"><Alert>{error}</Alert></div>}
          <div className="mt-5 flex gap-2">{actions(selected)}</div>
        </Modal>
      )}
    </>
  );
}
