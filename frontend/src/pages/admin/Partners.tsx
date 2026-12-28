import { useEffect, useState } from 'react';
import { DataTable, FieldDef, FormModal, PageHead } from '../../components/admin';
import { Alert, Spinner } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useEvent } from '../../context/EventContext';
import { api, assetUrl, errorMessage } from '../../services/api';
import type { Partner } from '../../types';

const FIELDS: FieldDef[] = [
  { name: 'name', label: 'Name', required: true },
  { name: 'category', label: 'Label under the name', required: true, hint: 'For example Co-organizer, Title Sponsor or Community Partner. Organizers also appear in the About section.' },
  { name: 'description', label: 'Short description', type: 'textarea', rows: 3 },
  { name: 'logo', label: 'Company logo (PNG, JPG or WEBP up to 2 MB; the first letter is shown without one)', type: 'image' },
  { name: 'website', label: 'Company page link', type: 'url', hint: 'Full address starting with https://. Clicking the card opens it in a new tab.' },
];

export default function PartnersAdmin() {
  const { can } = useAuth();
  const { event, reload } = useEvent();
  const [editing, setEditing] = useState<{ index: number; partner: Partial<Partner> } | null>(null);
  const [error, setError] = useState('');
  const list = event?.partners ?? [];
  const writable = can('manager');

  async function save(partners: Partner[]) {
    setError('');
    await api.put('/partners', { partners });
    await reload();
  }
  // Loaded as a visitor while Event Mode hides sponsorships: get the whole list first, so that saving never drops anyone.
  const partial = Boolean(event?.partnersHidden);
  useEffect(() => { if (partial) reload(); }, [partial]); // eslint-disable-line react-hooks/exhaustive-deps
  const change = (next: Partner[]) => save(next).catch((e) => setError(errorMessage(e)));
  const move = (i: number, by: number) => {
    const next = [...list];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    change(next);
  };

  if (partial) return <Spinner />;
  return (
    <>
      <PageHead title="Partners & Sponsors">{writable && <button className="btn-primary" onClick={() => setEditing({ index: -1, partner: { category: 'Sponsor' } })}>Add partner</button>}</PageHead>
      <p className="mb-4 text-sm text-soft">These cards appear on the homepage in this order. Add only confirmed organisations, with logos they have supplied.</p>
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}
      <DataTable
        columns={['Partner', 'Label', 'Description', 'Actions']}
        empty="No partners yet. The homepage says they will be announced soon."
        rows={list.map((p, i) => ({
          key: `${p.name}-${i}`,
          cells: [
            <span className="flex items-center gap-3">{p.logo && <img src={assetUrl(p.logo)} alt="" className="h-9 w-9 rounded-lg bg-white object-contain p-1" />}<b>{p.name}</b></span>,
            p.category,
            p.description || '—',
            writable ? (
              <div className="flex flex-wrap justify-end gap-2 md:justify-start">
                <button className="btn-sm" onClick={() => setEditing({ index: i, partner: p })}>Edit</button>
                <button className="btn-sm" disabled={i === 0} aria-label={`Move ${p.name} up`} onClick={() => move(i, -1)}>↑</button>
                <button className="btn-sm" disabled={i === list.length - 1} aria-label={`Move ${p.name} down`} onClick={() => move(i, 1)}>↓</button>
                <button className="btn-sm" onClick={() => window.confirm(`Remove ${p.name} from the homepage?`) && change(list.filter((_, x) => x !== i))}>Delete</button>
              </div>
            ) : null,
          ],
        }))}
      />
      {editing && (
        <FormModal title={editing.index < 0 ? 'Add partner' : 'Edit partner'} fields={FIELDS} source={editing.partner} submitLabel="Save"
          onClose={() => setEditing(null)}
          onSubmit={async (data) => {
            const partner = data as Partner;
            await save(editing.index < 0 ? [...list, partner] : list.map((p, i) => (i === editing.index ? partner : p)));
            setEditing(null);
          }} />
      )}
    </>
  );
}
