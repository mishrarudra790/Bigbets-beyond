import { useState } from 'react';
import { DataTable, FieldDef, FormModal, PageHead, Pager } from '../../components/admin';
import { PolicyText } from '../../components/Legal';
import { Alert, Async, Badge, Modal } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useFetch } from '../../hooks/useFetch';
import { api, errorMessage } from '../../services/api';
import type { PolicyType } from '../../types';
import { dateTime } from '../../utils/format';
import { ExportButtons } from './Operations';

interface Version {
  _id: string; type: PolicyType; version: number; title: string; content: string; paymentContent: string;
  requiresReacceptance: boolean; isDefault: boolean; publishedByEmail: string; createdAt: string;
}
interface Consent {
  _id: string; userId: string; registrationId: string; email: string; termsVersion: number; privacyVersion: number;
  communicationConsent: boolean; recordingConsent: boolean; action: string; acceptedAt: string;
}

const TYPES: [PolicyType, string][] = [['terms', 'Terms & Conditions'], ['privacy', 'Privacy Policy'], ['refund', 'Cancellation & Refund'], ['disclaimer', 'Disclaimer']];

function fields(type: PolicyType): FieldDef[] {
  return [
    { name: 'title', label: 'Title', required: true },
    { name: 'content', label: 'Policy text', type: 'textarea', rows: 16, required: true, hint: '"## " starts a heading, "- " starts a bullet' },
    ...(type === 'refund' ? [{ name: 'paymentContent', label: 'Payment terms (public only while paid registration is on)', type: 'textarea' as const, rows: 8 }] : []),
    ...(type === 'terms' || type === 'privacy' ? [{ name: 'requiresReacceptance', label: 'Material change: existing participants must accept again', type: 'checkbox' as const }] : []),
  ];
}

export default function LegalAdmin() {
  const { can } = useAuth();
  const { data, loading, error, reload } = useFetch<{ paidRegistrationEnabled: boolean; versions: Version[] }>('/admin/policies');
  const [tab, setTab] = useState<'policies' | 'consents' | 'payments'>('policies');
  const [type, setType] = useState<PolicyType>('terms');
  const [editing, setEditing] = useState<Version | null>(null);
  const [viewing, setViewing] = useState<Version | null>(null);
  const history = data?.versions.filter((v) => v.type === type) ?? [];
  const current = history[0];

  const tabs = (items: [string, string][], active: string, pick: (v: any) => void) => (
    <div className="mb-4 flex flex-wrap gap-2">
      {items.map(([key, name]) => (
        <button key={key} className={`btn-sm ${active === key ? '!border-neon !text-neon' : ''}`} aria-pressed={active === key} onClick={() => pick(key)}>{name}</button>
      ))}
    </div>
  );

  return (
    <>
      <PageHead title="Legal & consent" />
      {tabs([['policies', 'Policies'], ['consents', 'Consent records'], ['payments', 'Paid registration']], tab, setTab)}

      {tab === 'consents' && <Consents />}

      {tab !== 'consents' && (
        <Async loading={loading} error={error} retry={reload} empty={data ? false : undefined}>
          {tab === 'policies' && current && (
            <>
              {tabs(TYPES, type, setType)}
              {current.isDefault && <div className="mb-4"><Alert tone="info">This is the built-in draft. Have it reviewed, then publish your own version.</Alert></div>}
              {can('manager') && <button className="btn-primary mb-4" onClick={() => setEditing(current)}>Edit and publish new version</button>}
              <DataTable
                columns={['Version', 'Published', 'By', 'Re-accept', 'Actions']}
                rows={history.map((v, i) => ({
                  key: v._id,
                  cells: [
                    <span>v{v.version} {i === 0 && <span className="text-neon">(current)</span>}</span>,
                    dateTime(v.createdAt),
                    <span className="break-all">{v.publishedByEmail || 'Built-in draft'}</span>,
                    v.requiresReacceptance ? 'Required' : '—',
                    <button className="btn-sm" onClick={() => setViewing(v)}>View</button>,
                  ],
                }))}
              />
            </>
          )}
          {tab === 'payments' && data && <PaidRegistration enabled={data.paidRegistrationEnabled} onChanged={reload} />}
        </Async>
      )}

      {editing && (
        <FormModal
          title={`New version of ${editing.title}`}
          fields={fields(editing.type)}
          source={{ ...editing, requiresReacceptance: false }}
          submitLabel={`Publish version ${editing.version + 1}`}
          onClose={() => setEditing(null)}
          onSubmit={async (values) => {
            await api.post(`/admin/policies/${editing.type}`, { ...values, baseVersion: editing.version });
            setEditing(null);
            await reload();
          }}
        />
      )}
      {viewing && (
        <Modal title={`${viewing.title} · v${viewing.version}`} onClose={() => setViewing(null)}>
          <PolicyText text={viewing.content} />
          {viewing.paymentContent && <div className="mt-4"><PolicyText text={`## Payment terms\n${viewing.paymentContent}`} /></div>}
        </Modal>
      )}
    </>
  );
}

function Consents() {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [exportError, setExportError] = useState('');
  const list = useFetch<Consent[]>('/admin/consents', { page, ...(search ? { search } : {}) });
  const yes = (v: boolean) => (v ? 'Yes' : 'No');
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <input className="input sm:max-w-xs" type="search" aria-label="Search consent records" placeholder="Search email or Registration ID" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        <ExportButtons type="consents" onError={setExportError} />
      </div>
      {exportError && <div className="mb-4"><Alert>{exportError}</Alert></div>}
      <Async loading={list.loading} error={list.error} retry={list.reload} empty={list.data ? false : undefined}>
        <p className="mb-2 text-sm text-soft">{list.meta?.total ?? 0} records, newest first</p>
        <DataTable
          columns={['Participant', 'When', 'Action', 'Terms', 'Privacy', 'Updates', 'Recording']}
          empty="No consent records yet."
          rows={(list.data ?? []).map((c) => ({
            key: c._id,
            cells: [
              <span className="break-all" title={`User ID ${c.userId}`}>{c.email}<span className="block text-xs text-soft">{c.registrationId}</span></span>,
              dateTime(c.acceptedAt),
              <Badge value={c.action} />,
              `v${c.termsVersion}`,
              `v${c.privacyVersion}`,
              yes(c.communicationConsent),
              yes(c.recordingConsent),
            ],
          }))}
        />
        <Pager page={page} pages={list.meta?.pages ?? 1} onPage={setPage} />
      </Async>
    </>
  );
}

function PaidRegistration({ enabled, onChanged }: { enabled: boolean; onChanged: () => unknown }) {
  const { can } = useAuth();
  const [approved, setApproved] = useState(false);
  const [error, setError] = useState('');

  async function toggle() {
    setError('');
    try {
      await api.put('/admin/paid-registration', { enabled: !enabled, gatewayApproved: approved });
      await onChanged();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <div className="glass max-w-2xl space-y-4 p-5">
      <p className="font-semibold">Paid registration is <span className="text-neon">{enabled ? 'on' : 'off'}</span></p>
      <Alert tone="info">While this is off, paid entry is stopped: paid passes are hidden from the website and nobody can pay or upgrade. Free entry stays open, and people who have already paid keep their passes. When this is on, any ticket with a price above 0 is paid through PayU's checkout and the seat is confirmed only after PayU reports success. Free tickets stay free. Before turning it on: publish your refund policy with payment terms (Policies tab, Cancellation & Refund), set ticket prices, and make sure the PayU key and salt are set on the server.</Alert>
      {!enabled && (
        <label className="flex gap-3 text-sm">
          <input type="checkbox" className="h-5 w-5 shrink-0 accent-[#2057A6]" checked={approved} onChange={(e) => setApproved(e.target.checked)} />
          The payment gateway has been approved, and our refund policy and payment terms are final.
        </label>
      )}
      {error && <Alert>{error}</Alert>}
      {can('superadmin') ? (
        <button className={enabled ? 'btn-ghost' : 'btn-primary'} disabled={!enabled && !approved} onClick={toggle}>{enabled ? 'Turn off' : 'Turn on'}</button>
      ) : (
        <p className="text-sm text-soft">Only a superadmin can change this.</p>
      )}
    </div>
  );
}
