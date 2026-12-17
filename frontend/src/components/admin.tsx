import { FormEvent, ReactNode, useState } from 'react';
import { api, errorMessage } from '../services/api';
import { eventZone, fromZoneInput, toZoneInput } from '../utils/format';
import { Alert, Field, Modal } from './ui';

export const PageHead = ({ title, children }: { title: string; children?: ReactNode }) => (
  <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
    <h1 className="text-2xl font-semibold">{title}</h1>
    <div className="flex flex-wrap gap-2">{children}</div>
  </div>
);

/** A table on wider screens, stacked cards on phones. */
export function DataTable({ columns, rows, empty = 'Nothing here yet.' }: { columns: string[]; rows: { key: string; cells: ReactNode[] }[]; empty?: string }) {
  if (!rows.length) return <p className="glass px-5 py-8 text-center text-sm text-soft">{empty}</p>;
  return (
    <div className="md:glass md:overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="hidden md:table-header-group">
          <tr className="border-b border-white/10 text-xs uppercase tracking-wider text-white/45">
            {columns.map((c) => <th key={c} className="px-4 py-3 font-medium">{c}</th>)}
          </tr>
        </thead>
        <tbody className="block space-y-3 md:table-row-group md:space-y-0">
          {rows.map((row) => (
            <tr key={row.key} className="glass block p-3 md:table-row md:rounded-none md:border-0 md:border-b md:border-white/5 md:bg-transparent md:p-0">
              {row.cells.map((cell, i) => (
                <td key={i} className="flex items-start justify-between gap-3 py-1.5 md:table-cell md:px-4 md:py-3 md:align-top">
                  <span className="shrink-0 text-xs text-white/45 md:hidden">{columns[i]}</span>
                  <div className="min-w-0 break-words text-right md:text-left">{cell}</div>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export const Pager = ({ page, pages, onPage }: { page: number; pages: number; onPage: (p: number) => void }) =>
  pages > 1 ? (
    <div className="mt-4 flex items-center justify-center gap-3 text-sm">
      <button className="btn-sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
      <span className="text-white/50">Page {page} of {pages}</span>
      <button className="btn-sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</button>
    </div>
  ) : null;

export interface FieldDef {
  name: string;
  label: string;
  type?: 'text' | 'textarea' | 'number' | 'select' | 'multiselect' | 'datetime' | 'checkbox' | 'url' | 'email' | 'password' | 'lines' | 'image';
  options?: { value: string; label: string }[];
  required?: boolean;
  hint?: string;
  min?: number;
  max?: number;
  step?: number;
  rows?: number;
}

type Values = Record<string, any>;

function initial(fields: FieldDef[], source: Values) {
  return Object.fromEntries(
    fields.map((f) => {
      const v = source[f.name];
      if (f.type === 'checkbox') return [f.name, Boolean(v)];
      if (f.type === 'multiselect') return [f.name, v ?? []];
      if (f.type === 'datetime') return [f.name, toZoneInput(v)];
      if (f.type === 'lines') return [f.name, (v ?? []).join('\n')];
      return [f.name, v ?? ''];
    }),
  );
}

function payload(fields: FieldDef[], values: Values) {
  return Object.fromEntries(
    fields.map((f) => {
      const v = values[f.name];
      if (f.type === 'datetime') return [f.name, fromZoneInput(v)];
      if (f.type === 'lines') return [f.name, String(v).split('\n').map((s) => s.trim()).filter(Boolean)];
      return [f.name, v];
    }),
  );
}

export function EntityForm({ fields, source, submitLabel = 'Save', onSubmit }: { fields: FieldDef[]; source: Values; submitLabel?: string; onSubmit: (data: Values) => Promise<unknown> }) {
  const [values, setValues] = useState<Values>(() => initial(fields, source));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (name: string, value: unknown) => setValues((v) => ({ ...v, [name]: value }));

  async function upload(name: string, file?: File) {
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const form = new FormData();
      form.append('image', file);
      set(name, (await api.post('/uploads', form)).data.data.url);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await onSubmit(payload(fields, values));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {fields.map((f) => {
        const common = { className: 'input', required: f.required, value: values[f.name], onChange: (e: any) => set(f.name, e.target.value) };
        if (f.type === 'checkbox') {
          return (
            <label key={f.name} className="flex min-h-[44px] items-center gap-3 text-sm">
              <input type="checkbox" className="h-5 w-5 accent-[#00D9FF]" checked={values[f.name]} onChange={(e) => set(f.name, e.target.checked)} />
              {f.label}
            </label>
          );
        }
        if (f.type === 'multiselect') {
          return (
            <fieldset key={f.name}>
              <legend className="label">{f.label}</legend>
              <div className="max-h-40 overflow-y-auto rounded-lg border border-white/15 p-2">
                {f.options?.length ? f.options.map((o) => (
                  <label key={o.value} className="flex items-center gap-2 py-1.5 text-sm">
                    <input type="checkbox" className="accent-[#00D9FF]" checked={values[f.name].includes(o.value)}
                      onChange={(e) => set(f.name, e.target.checked ? [...values[f.name], o.value] : values[f.name].filter((x: string) => x !== o.value))} />
                    {o.label}
                  </label>
                )) : <p className="text-sm text-white/45">Nothing to choose yet.</p>}
              </div>
            </fieldset>
          );
        }
        return (
          <Field key={f.name} label={f.label} hint={f.type === 'datetime' ? `Event time zone: ${eventZone()}` : f.hint}>
            {f.type === 'textarea' || f.type === 'lines' ? (
              <textarea rows={f.rows ?? 4} {...common} />
            ) : f.type === 'select' ? (
              <select {...common}>
                {f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            ) : f.type === 'image' ? (
              <div className="space-y-2">
                <input type="file" accept="image/jpeg,image/png,image/webp" className="block w-full text-sm" onChange={(e) => upload(f.name, e.target.files?.[0])} />
                <input placeholder="…or paste an image URL" {...common} />
              </div>
            ) : (
              <input type={f.type === 'datetime' ? 'datetime-local' : f.type ?? 'text'} min={f.min} max={f.max} step={f.step} {...common} />
            )}
          </Field>
        );
      })}
      {error && <Alert>{error}</Alert>}
      <button className="btn-primary w-full" disabled={busy}>{busy ? 'Working…' : submitLabel}</button>
    </form>
  );
}

export function FormModal({ title, onClose, ...form }: { title: string; onClose: () => void; fields: FieldDef[]; source: Values; submitLabel?: string; onSubmit: (data: Values) => Promise<unknown> }) {
  return (
    <Modal title={title} onClose={onClose}>
      <EntityForm {...form} />
    </Modal>
  );
}
