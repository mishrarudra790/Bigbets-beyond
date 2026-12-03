import { useState } from 'react';
import { DataTable, FieldDef, FormModal, PageHead } from '../../components/admin';
import { Alert, Async, Avatar, Badge } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useFetch } from '../../hooks/useFetch';
import { api, errorMessage } from '../../services/api';

interface TableRow { _id: string; name: string; designation: string; organization: string; description: string; image: string; meetingUrl: string; enabled: boolean; order: number }

const FIELDS: FieldDef[] = [
  { name: 'name', label: 'Name', required: true },
  { name: 'designation', label: 'Designation (e.g. Investor, SVP)', required: true },
  { name: 'organization', label: 'Organization' },
  { name: 'description', label: 'Short description', type: 'textarea' },
  { name: 'image', label: 'Photograph', type: 'image', hint: 'JPG, PNG or WebP up to 2 MB' },
  { name: 'meetingUrl', label: 'Table meeting link', type: 'url', hint: 'Participants are sent here when they join' },
  { name: 'order', label: 'Display order', type: 'number' },
  { name: 'enabled', label: 'Visible to participants', type: 'checkbox' },
];

export default function TablesAdmin() {
  const { can } = useAuth();
  const { data, loading, error, reload } = useFetch<TableRow[]>('/admin/tables');
  const [editing, setEditing] = useState<Partial<TableRow> | null>(null);
  const [actionError, setActionError] = useState('');
  const writable = can('manager');

  async function remove(t: TableRow) {
    if (!window.confirm(`Delete the card for "${t.name}"? This cannot be undone.`)) return;
    setActionError('');
    try {
      await api.delete(`/admin/tables/${t._id}`);
      await reload();
    } catch (e) {
      setActionError(errorMessage(e));
    }
  }

  return (
    <>
      <PageHead title="Table cards">{writable && <button className="btn-primary" onClick={() => setEditing({ enabled: true, order: data?.length ?? 0 })}>Add card</button>}</PageHead>
      {actionError && <div className="mb-4"><Alert>{actionError}</Alert></div>}
      <Async loading={loading} error={error} retry={reload} empty={data ? false : undefined}>
        <DataTable
          columns={['Person', 'Designation', 'Link', 'State', 'Actions']}
          empty="No cards yet. Add one to open a table."
          rows={(data ?? []).map((t) => ({
            key: t._id,
            cells: [
              <span className="flex items-center gap-3"><Avatar name={t.name} image={t.image} className="h-10 w-10 shrink-0 rounded-full !text-sm" />{t.name}</span>,
              <span>{t.designation}{t.organization && <span className="block text-xs text-soft">{t.organization}</span>}</span>,
              t.meetingUrl ? 'Set' : <span className="text-violet-300">Missing</span>,
              <Badge value={t.enabled ? 'visible' : 'hidden'} />,
              writable ? (
                <div className="flex flex-wrap justify-end gap-2 md:justify-start">
                  <button className="btn-sm" onClick={() => setEditing(t)}>Edit</button>
                  <button className="btn-sm" onClick={() => remove(t)}>Delete</button>
                </div>
              ) : null,
            ],
          }))}
        />
      </Async>
      {editing && (
        <FormModal
          title={editing._id ? 'Edit card' : 'Add card'}
          fields={FIELDS}
          source={editing}
          onClose={() => setEditing(null)}
          onSubmit={async (values) => {
            if (editing._id) await api.put(`/admin/tables/${editing._id}`, values);
            else await api.post('/admin/tables', values);
            setEditing(null);
            await reload();
          }}
        />
      )}
    </>
  );
}
