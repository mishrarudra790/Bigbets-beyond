import { FormEvent, useCallback, useEffect, useState } from 'react';
import { PageHead } from '../../components/admin';
import { Alert, Async, Field } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useFetch } from '../../hooks/useFetch';
import { api, errorMessage } from '../../services/api';
import { downloadFile } from './adShared';

const TABS = [['overview', 'Overview'], ['attendees', 'Attendees'], ['sessions', 'Active sessions'], ['log', 'Security log'], ['verify', 'Verify a ticket'], ['settings', 'Settings']] as const;
type Tab = (typeof TABS)[number][0];
const CATEGORY: Record<string, string> = { free: 'Free Entry', 'main-stage': 'Main Stage', exhibitor: 'Startup Exhibitor', platinum: 'Premium Platinum', diamond: 'Diamond Partner' };
const EVENT_LABEL: Record<string, string> = {
  duplicate_registration: 'Repeated registration', duplicate_admission: 'Blocked second device', session_takeover: 'Session ended by its owner', copied_ticket: 'Copied ticket used', invalid_qr: 'Invalid or forged QR/ticket ID',
  login_failed: 'Failed login', login_locked: 'Account locked', password_reset: 'Password reset', ticket_suspended: 'Ticket suspended', ticket_revoked: 'Ticket revoked', ticket_restored: 'Ticket restored',
  session_terminated: 'Session terminated by an administrator', payment_invalid: 'Forged payment confirmation', access_denied: 'Access denied', email_verified: 'Email verified', settings_changed: 'Security settings changed',
};
const TONE: Record<string, string> = { active: 'border-emerald-300 bg-emerald-50 text-emerald-800', suspended: 'border-amber-300 bg-amber-50 text-amber-800', revoked: 'border-red-200 bg-red-50 text-red-700' };
const when = (iso?: string | null) => (iso ? new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '—');
const Badge = ({ value }: { value: string }) => <span className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${TONE[value] ?? 'border-line bg-ice/[0.05] text-soft'}`}>{value}</span>;

interface Overview {
  totalRegistered: number; verified: number; freeEntry: number; paid: number; activeNow: number; uniqueJoined: number; blockedDuplicateSessions: number; blockedDuplicateSessions24h: number;
  revoked: number; suspended: number; suspiciousAttempts: number; suspiciousAttempts24h: number; failedLogins24h: number; byCategory: Record<string, number>;
}
interface Row { _id: string; registrationId: string; ticketCode: string; name: string; email: string; category: string; registrationStatus: string; payment: string; ticketStatus: string; emailVerified: boolean; activeNow: boolean; device: string; lastLoginAt: string | null }

/** Re-reads a list every few seconds, so the figures follow what is happening. */
function useLive<T>(url: string, params?: Record<string, unknown>, ms = 10_000) {
  const f = useFetch<T>(url, params);
  useEffect(() => {
    const id = window.setInterval(() => { if (document.visibilityState === 'visible') f.refresh(); }, ms);
    return () => window.clearInterval(id);
  }, [f.refresh, ms]); // eslint-disable-line react-hooks/exhaustive-deps
  return f;
}

const Card = ({ label, value, hint, tone = '' }: { label: string; value: number | string; hint?: string; tone?: string }) => (
  <div className={`glass p-4 ${tone}`}><p className="text-xs font-semibold uppercase tracking-wider text-soft">{label}</p><p className="mt-1 font-display text-2xl font-bold text-ice">{typeof value === 'number' ? value.toLocaleString() : value}</p>{hint && <p className="text-xs text-soft">{hint}</p>}</div>
);

function OverviewTab() {
  const o = useLive<Overview>('/admin/security/overview');
  return (
    <Async loading={o.loading && !o.data} error={o.error} retry={o.reload}>
      {o.data && (
        <div className="space-y-4">
          <p className="text-sm text-soft">Updates every few seconds.</p>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
            <Card label="Registered attendees" value={o.data.totalRegistered} />
            <Card label="Verified attendees" value={o.data.verified} hint="Email address verified" />
            <Card label="Free Entry" value={o.data.freeEntry} />
            <Card label="Paid registrations" value={o.data.paid} />
            <Card label="Active right now" value={o.data.activeNow} tone="ring-1 ring-emerald-300" />
            <Card label="Joined the event" value={o.data.uniqueJoined} hint="Unique attendees" />
            <Card label="Blocked duplicate sessions" value={o.data.blockedDuplicateSessions} hint={`${o.data.blockedDuplicateSessions24h} in the last 24 hours`} />
            <Card label="Revoked tickets" value={o.data.revoked} hint={`${o.data.suspended} suspended`} />
            <Card label="Suspicious attempts" value={o.data.suspiciousAttempts} hint={`${o.data.suspiciousAttempts24h} in the last 24 hours`} tone={o.data.suspiciousAttempts24h ? 'ring-1 ring-amber-300' : ''} />
            <Card label="Failed logins (24 h)" value={o.data.failedLogins24h} />
          </div>
          <div className="glass p-4">
            <h2 className="mb-2 text-base font-semibold">Registrations by ticket category</h2>
            <ul className="grid gap-2 sm:grid-cols-3 lg:grid-cols-5">{Object.entries(o.data.byCategory).map(([k, n]) => <li key={k} className="rounded-xl border border-line/70 bg-slate2 px-3 py-2 text-sm"><b>{n}</b> · {CATEGORY[k] ?? k}</li>)}</ul>
          </div>
          <ReportButtons />
        </div>
      )}
    </Async>
  );
}

function ReportButtons() {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  async function get(format: 'xlsx' | 'csv') {
    setBusy(format);
    setError('');
    try { await downloadFile('/admin/security/report', { format }, `beyond-attendance.${format}`); } catch (e) { setError(errorMessage(e)); } finally { setBusy(''); }
  }
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-primary" disabled={Boolean(busy)} onClick={() => get('xlsx')}>{busy === 'xlsx' ? 'Preparing…' : 'Download attendance (Excel)'}</button>
        <button type="button" className="btn-ghost" disabled={Boolean(busy)} onClick={() => get('csv')}>{busy === 'csv' ? 'Preparing…' : 'Download attendance (CSV)'}</button>
      </div>
      {error && <Alert>{error}</Alert>}
      <p className="text-xs text-soft">Every registration with its ticket ID, status, and when the attendee first and last joined. The full registration list is under Reports.</p>
    </div>
  );
}

function AttendeesTab({ canAct }: { canAct: boolean }) {
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  useEffect(() => { const t = window.setTimeout(() => { setQ(search); setPage(1); }, 300); return () => window.clearTimeout(t); }, [search]);
  const list = useLive<Row[]>('/admin/security/attendees', { search: q, status, page }, 15_000);
  const pages = list.meta?.pages ?? 1;

  const act = useCallback(async (r: Row, action: string, label: string, confirm = '') => {
    if (confirm && !window.confirm(confirm)) return;
    const note = action === 'suspend' || action === 'revoke' ? window.prompt(`Reason for ${label.toLowerCase()} (optional)`) ?? '' : '';
    setError(''); setNotice('');
    try {
      await api.post(`/admin/security/attendees/${r._id}/action`, { action, note });
      setNotice(`${label}: done for ${r.name}.`);
      list.reload();
    } catch (e) { setError(errorMessage(e)); }
  }, [list]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Search by name, email or ticket ID"><input className="input !w-72 max-w-full" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="e.g. BYD27-FREE-… or asha@" /></Field>
        <Field label="Ticket status"><select className="input" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">All</option><option value="active">Active</option><option value="suspended">Suspended</option><option value="revoked">Revoked</option></select></Field>
      </div>
      {notice && <Alert tone="success">{notice}</Alert>}
      {error && <Alert>{error}</Alert>}
      <Async loading={list.loading && !list.data} error={list.error} retry={list.reload} empty={!list.data?.length} emptyText="No attendees match.">
        <div className="glass overflow-x-auto">
          <table className="w-full min-w-[60rem] text-left text-sm">
            <thead><tr className="border-b border-line/60 text-xs uppercase tracking-wider text-soft">{['Ticket ID', 'Attendee', 'Category', 'Payment', 'Ticket', 'Email', 'In event', 'Actions'].map((h) => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}</tr></thead>
            <tbody>
              {list.data?.map((r) => (
                <tr key={r._id} className="border-b border-line/40 align-top">
                  <td className="px-4 py-3 font-mono text-xs">{r.ticketCode || <span className="text-soft">none yet</span>}</td>
                  <td className="px-4 py-3"><b>{r.name}</b><p className="break-all text-xs text-soft">{r.email}</p></td>
                  <td className="px-4 py-3">{CATEGORY[r.category] ?? r.category}</td>
                  <td className="px-4 py-3 capitalize">{r.payment.replace('_', ' ')}</td>
                  <td className="px-4 py-3"><Badge value={r.ticketStatus} /></td>
                  <td className="px-4 py-3">{r.emailVerified ? '✓ verified' : 'not verified'}</td>
                  <td className="px-4 py-3">{r.activeNow ? <span className="font-semibold text-emerald-700">● active{r.device ? ` · ${r.device.slice(0, 24)}` : ''}</span> : <span className="text-soft">—</span>}</td>
                  <td className="px-4 py-3">
                    {canAct ? (
                      <div className="flex flex-wrap gap-1.5">
                        {r.ticketStatus === 'active' ? (
                          <>
                            <button type="button" className="btn-sm" onClick={() => act(r, 'suspend', 'Suspend')}>Suspend</button>
                            <button type="button" className="btn-sm" onClick={() => act(r, 'revoke', 'Revoke', `Revoke ${r.name}'s ticket? They lose access until you restore it.`)}>Revoke</button>
                          </>
                        ) : <button type="button" className="btn-sm" onClick={() => act(r, 'restore', 'Restore')}>Restore</button>}
                        {r.activeNow && <button type="button" className="btn-sm" onClick={() => act(r, 'terminate-sessions', 'End session', `End ${r.name}'s active session?`)}>End session</button>}
                        {!r.emailVerified && <button type="button" className="btn-sm" onClick={() => act(r, 'verify-email', 'Mark verified')}>Mark verified</button>}
                        <button type="button" className="btn-sm" onClick={() => act(r, 'regenerate-qr', 'New QR code', 'Issue a new QR code? The old one stops working.')}>New QR</button>
                        <button type="button" className="btn-sm" onClick={() => act(r, 'sign-out-everywhere', 'Sign out everywhere', `Sign ${r.name} out on every device and cancel their earlier links?`)}>Sign out everywhere</button>
                      </div>
                    ) : <span className="text-xs text-soft">View only</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {pages > 1 && (
          <div className="mt-4 flex items-center justify-center gap-3 text-sm">
            <button className="btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
            <span className="text-soft">Page {page} of {pages}</span>
            <button className="btn-sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button>
          </div>
        )}
      </Async>
    </div>
  );
}

interface SessionRow { _id: string; name: string; email: string; ticketCode: string; device: string; ip: string; startedAt: string; lastSeen: string; status: string; endReason: string }
function SessionsTab({ canAct }: { canAct: boolean }) {
  const s = useLive<SessionRow[]>('/admin/security/sessions', undefined, 8_000);
  const [error, setError] = useState('');
  async function end(row: SessionRow) {
    if (!window.confirm(`End ${row.name}'s session? They can rejoin on any one device.`)) return;
    setError('');
    try { await api.post(`/admin/security/sessions/${row._id}/terminate`); s.reload(); } catch (e) { setError(errorMessage(e)); }
  }
  return (
    <div className="space-y-3">
      <p className="text-sm text-soft">Everyone admitted to the event now, and sessions that ended in the last hour. Updates every few seconds.</p>
      {error && <Alert>{error}</Alert>}
      <Async loading={s.loading && !s.data} error={s.error} retry={s.reload} empty={!s.data?.length} emptyText="Nobody is in the event right now.">
        <div className="glass overflow-x-auto">
          <table className="w-full min-w-[52rem] text-left text-sm">
            <thead><tr className="border-b border-line/60 text-xs uppercase tracking-wider text-soft">{['Attendee', 'Ticket ID', 'Device', 'Started', 'Last seen', 'Status', ''].map((h) => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}</tr></thead>
            <tbody>
              {s.data?.map((r) => (
                <tr key={r._id} className="border-b border-line/40">
                  <td className="px-4 py-3"><b>{r.name}</b><p className="text-xs text-soft">{r.email}</p></td>
                  <td className="px-4 py-3 font-mono text-xs">{r.ticketCode}</td>
                  <td className="px-4 py-3 text-xs">{r.device.slice(0, 60)}<p className="text-soft">{r.ip}</p></td>
                  <td className="px-4 py-3 text-xs">{when(r.startedAt)}</td>
                  <td className="px-4 py-3 text-xs">{when(r.lastSeen)}</td>
                  <td className="px-4 py-3"><span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${r.status === 'active' ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-line bg-ice/[0.05] text-soft'}`}>{r.status}{r.endReason ? ` · ${r.endReason}` : ''}</span></td>
                  <td className="px-4 py-3">{canAct && r.status === 'active' && <button type="button" className="btn-sm" onClick={() => end(r)}>Terminate</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Async>
    </div>
  );
}

interface EventRow { _id: string; type: string; at: string; ip: string; email: string; name: string; ticketCode: string; detail?: Record<string, unknown> }
function LogTab() {
  const [type, setType] = useState('');
  const [page, setPage] = useState(1);
  const f = useLive<EventRow[]>('/admin/security/events', { type, page }, 15_000);
  const pages = f.meta?.pages ?? 1;
  return (
    <div className="space-y-3">
      <Field label="Show"><select className="input !w-auto" value={type} onChange={(e) => { setType(e.target.value); setPage(1); }}><option value="">Everything</option>{Object.entries(EVENT_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      <Async loading={f.loading && !f.data} error={f.error} retry={f.reload} empty={!f.data?.length} emptyText="Nothing has been recorded yet.">
        <div className="glass overflow-x-auto">
          <table className="w-full min-w-[52rem] text-left text-sm">
            <thead><tr className="border-b border-line/60 text-xs uppercase tracking-wider text-soft">{['When', 'What happened', 'Who', 'Ticket ID', 'Address', 'Details'].map((h) => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}</tr></thead>
            <tbody>
              {f.data?.map((e) => (
                <tr key={e._id} className="border-b border-line/40 align-top">
                  <td className="whitespace-nowrap px-4 py-2 text-xs">{when(e.at)}</td>
                  <td className="px-4 py-2 font-medium">{EVENT_LABEL[e.type] ?? e.type}</td>
                  <td className="px-4 py-2 text-xs">{e.name && <b>{e.name}</b>}<p className="break-all text-soft">{e.email}</p></td>
                  <td className="px-4 py-2 font-mono text-xs">{e.ticketCode}</td>
                  <td className="px-4 py-2 text-xs">{e.ip}</td>
                  <td className="max-w-xs break-words px-4 py-2 text-xs text-soft">{e.detail ? JSON.stringify(e.detail).slice(0, 160) : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {pages > 1 && <div className="mt-4 flex items-center justify-center gap-3 text-sm"><button className="btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button><span className="text-soft">Page {page} of {pages}</span><button className="btn-sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button></div>}
      </Async>
    </div>
  );
}

interface Verified { ticketCode: string; via: string; name: string; email: string; category: string; registrationStatus: string; ticketStatus: string; emailVerified: boolean; registeredAt: string; activeNow: boolean; valid: boolean }
function VerifyTab() {
  const [code, setCode] = useState('');
  const [result, setResult] = useState<Verified | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError(''); setResult(null);
    try { setResult((await api.post('/admin/tickets/verify', { code })).data.data); } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  }
  return (
    <div className="max-w-xl space-y-4">
      <p className="text-sm text-soft">Paste or scan a ticket ID or the text of a QR code. A QR code alone never grants entry; this check shows who owns the ticket and whether it is in good standing.</p>
      <form onSubmit={submit} className="flex gap-2">
        <input className="input" aria-label="Ticket ID or QR text" value={code} onChange={(e) => setCode(e.target.value)} placeholder="BYD27-FREE-… or BYD27.…" />
        <button className="btn-primary shrink-0" disabled={busy || code.trim().length < 8}>{busy ? 'Checking…' : 'Verify'}</button>
      </form>
      {error && <Alert>{error}</Alert>}
      {result && (
        <div className={`glass space-y-1 p-4 ${result.valid ? 'ring-1 ring-emerald-300' : 'ring-1 ring-red-200'}`}>
          <p className="font-display text-lg font-bold">{result.valid ? '✓ Valid ticket' : '✕ Not valid'}</p>
          <p><b>{result.name}</b> · {result.email}</p>
          <p className="font-mono text-sm">{result.ticketCode}</p>
          <p className="text-sm">{CATEGORY[result.category] ?? result.category} · registration {result.registrationStatus} · <Badge value={result.ticketStatus} /> · {result.emailVerified ? 'email verified' : 'email not verified'}</p>
          <p className="text-sm text-soft">{result.activeNow ? 'Currently in the event.' : 'Not in the event right now.'} Registered {when(result.registeredAt)}.</p>
        </div>
      )}
    </div>
  );
}

interface Settings { singleSession: Record<string, boolean>; requireEmailVerification: boolean; heartbeatTtlSec: number; categories: string[] }
function SettingsTab({ canEdit }: { canEdit: boolean }) {
  const s = useFetch<Settings>('/admin/security/settings');
  const [draft, setDraft] = useState<Settings | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (s.data) setDraft(s.data); }, [s.data]);
  if (!draft) return <Async loading={s.loading} error={s.error} retry={s.reload}>{null}</Async>;
  async function save() {
    setBusy(true); setNotice(null);
    try {
      const { categories: _c, ...body } = draft!;
      await api.put('/admin/security/settings', body);
      setNotice({ ok: true, text: 'Saved. The new rules apply straight away.' });
      s.reload();
    } catch (e) { setNotice({ ok: false, text: errorMessage(e) }); } finally { setBusy(false); }
  }
  return (
    <div className="max-w-2xl space-y-5">
      {!canEdit && <Alert tone="info">Only the Super Admin can change these settings.</Alert>}
      <div className="glass space-y-3 p-5">
        <h2 className="text-lg font-semibold">One active device per ticket</h2>
        <p className="text-sm text-soft">When on, a ticket in that category can be admitted to the event on one device at a time. The attendee can end the other session after entering their password again. Public website pages are never restricted.</p>
        {draft.categories.map((c) => (
          <label key={c} className="flex min-h-[44px] items-center gap-3 text-sm"><input type="checkbox" className="h-5 w-5 accent-[#2057A6]" disabled={!canEdit} checked={draft.singleSession[c] ?? false} onChange={(e) => setDraft({ ...draft, singleSession: { ...draft.singleSession, [c]: e.target.checked } })} />{CATEGORY[c] ?? c}</label>
        ))}
        <Field label="A session ends after this many seconds without a heartbeat" hint="Lets someone rejoin from another device after their connection dropped. 30 to 600."><input className="input !w-32" type="number" min={30} max={600} disabled={!canEdit} value={draft.heartbeatTtlSec} onChange={(e) => setDraft({ ...draft, heartbeatTtlSec: Number(e.target.value) })} /></Field>
      </div>
      <div className="glass space-y-2 p-5">
        <h2 className="text-lg font-semibold">Email verification</h2>
        <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-0.5 h-5 w-5 accent-[#2057A6]" disabled={!canEdit} checked={draft.requireEmailVerification} onChange={(e) => setDraft({ ...draft, requireEmailVerification: e.target.checked })} /><span>Require a verified email before an attendee can enter the event<span className="block text-xs text-soft">Attendees who have not verified are asked to, and can request a new email. You can mark someone verified in the Attendees tab.</span></span></label>
      </div>
      {notice && <Alert tone={notice.ok ? 'success' : undefined}>{notice.text}</Alert>}
      {canEdit && <button type="button" className="btn-primary" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save settings'}</button>}
      <p className="text-xs text-soft">Which sections each ticket category can enter is set under Summit Experience &amp; Access Management and Ticket Management.</p>
    </div>
  );
}

/** Ticket Management → Authentication & Security. Everything here is checked again on the server for the administrator's role. */
export default function SecurityAdmin() {
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>('overview');
  const canAct = user?.role === 'superadmin' || user?.role === 'manager';
  return (
    <div>
      <PageHead title="Authentication & Security" />
      <div role="tablist" aria-label="Authentication and security" className="-mx-1 mb-6 flex gap-1 overflow-x-auto rounded-2xl border border-line bg-slate2 p-1">
        {TABS.map(([k, label]) => (
          <button key={k} role="tab" type="button" aria-selected={tab === k} onClick={() => setTab(k)} className={`shrink-0 rounded-xl px-4 py-2 text-sm font-semibold transition ${tab === k ? 'bg-electric text-white' : 'text-ice hover:bg-ice/[0.05]'}`}>{label}</button>
        ))}
      </div>
      {tab === 'overview' && <OverviewTab />}
      {tab === 'attendees' && <AttendeesTab canAct={canAct} />}
      {tab === 'sessions' && <SessionsTab canAct={canAct} />}
      {tab === 'log' && <LogTab />}
      {tab === 'verify' && <VerifyTab />}
      {tab === 'settings' && <SettingsTab canEdit={user?.role === 'superadmin'} />}
    </div>
  );
}
