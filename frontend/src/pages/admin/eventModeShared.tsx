import { BASE } from '../../services/base';
import { ReactNode, useState } from 'react';
import { Alert, Field, Modal } from '../../components/ui';
import type { EventPart } from '../../context/SiteContext';
import { api, assetUrl, errorMessage } from '../../services/api';
import { day, time, zoneName } from '../../utils/format';

export type Mode = 'normal' | 'summit' | 'event';
export type Status = 'draft' | 'published' | 'completed' | 'archived';
export type Visibility = Record<EventPart, boolean>;
export interface Target { mode: Mode; eventId: string | null }
export interface EventRow { _id: string; slug: string; name: string; status: Status; startTime: string; endTime: string; timeZone: string; capacity: number; seats: number; stats: { views: number; joins: number }; registration: string }
export interface Schedule extends Target { _id: string; action: 'activate' | 'deactivate'; restore: { mode: Mode | 'previous'; eventId: string | null } | null; at: string; timeZone: string; status: 'pending' | 'done' | 'skipped' | 'cancelled'; note: string; createdBy: string }
export interface Overview extends Target {
  version: number; name: string; changedAt: string | null; changedBy: string; previous: (Target & { name: string; blocked: string | null }) | null;
  visibility: Visibility; normalPage: { title: string; text: string }; schedules: Schedule[]; events: EventRow[]; summit: { name: string; startTime: string; published: boolean };
  history: { id: string; action: string; target: string; detail?: any; by: string; at: string }[];
}

export const PARTS: [EventPart, string, string, string][] = [
  // key, name, what it is for the summit, what it is for a temporary event
  ['homepage', 'Event homepage', 'Off: "/" shows the regular website', 'Off: the event only has its own address, and "/" shows the regular website'],
  ['hero', 'Hero banner', 'The 3D venue or the standard opening', 'The opening with title, date and button'],
  ['speakers', 'Speakers and guests', '', ''],
  ['agenda', 'Event agenda', '', ''],
  ['registration', 'Registration', 'The form and every Register button', 'The registration form'],
  ['ticketing', 'Ticketing', 'Paid passes, prices, upgrades and payments. Free entry stays', 'A ticket number on each registration'],
  ['stage', 'Main Stage', '', ''],
  ['qa', 'Live Expert Q&A', '', ''],
  ['experts', 'Expert and Investor Interaction', '', ''],
  ['startups', 'Startup Exhibition', '', ''],
  ['networking', 'Global Networking', 'Includes the virtual rooms and tables', ''],
  ['sponsorships', 'Sponsorships', '', ''],
  ['ads', 'Advertisements', '', 'Shows the ads set up under Advertisements'],
  ['ticker', 'News ticker', '', ''],
  ['countdown', 'Countdown timer', '', ''],
  ['nav', 'Event links in the menu', '', ''],
];

export function PartToggles({ value, onChange, summit }: { value: Visibility; onChange: (v: Visibility) => void; summit: boolean }) {
  return (
    <div className="grid gap-x-6 sm:grid-cols-2">
      {PARTS.map(([key, name, a, b]) => (
        <label key={key} className="flex min-h-[44px] cursor-pointer items-start gap-3 border-b border-line/50 py-2.5 text-sm">
          <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[#2057A6]" checked={value[key]} onChange={(e) => onChange({ ...value, [key]: e.target.checked })} />
          <span><b className="font-semibold">{name}</b>{(summit ? a : b) && <span className="block text-xs text-soft">{summit ? a : b}</span>}</span>
        </label>
      ))}
    </div>
  );
}

export const at = (iso: string, zone: string) => `${day(iso, zone)}, ${time(iso, zone)} ${zoneName(iso, zone)}`;
export const preview = (t: string) => window.open(`${BASE}/?preview=${t}`, '_blank', 'noopener');

export const NOTICE = 'Switching the event mode will change the publicly visible event. All existing event data, registrations and settings will remain preserved.';
/** Every change of the public event is confirmed here first. */
export function Confirm({ title, action, onClose, onConfirm, children }: { title: string; action: string; onClose: () => void; onConfirm: () => Promise<unknown>; children?: ReactNode }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async () => {
    setBusy(true);
    setError('');
    try { await onConfirm(); onClose(); } catch (e) { setError(errorMessage(e)); setBusy(false); }
  };
  return (
    <Modal title={title} onClose={onClose}>
      <p className="text-sm">{NOTICE}</p>
      {children && <div className="mt-4">{children}</div>}
      {error && <div className="mt-4"><Alert>{error}</Alert></div>}
      <div className="mt-6 flex flex-wrap justify-end gap-3">
        <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
        <button type="button" className="btn-primary" disabled={busy} onClick={run}>{busy ? 'Working…' : action}</button>
      </div>
    </Modal>
  );
}

export function ImageField({ label, hint, value, onChange }: { label: string; hint?: string; value: string; onChange: (url: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function upload(file?: File) {
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const form = new FormData();
      form.append('image', file);
      onChange((await api.post('/admin/event-mode/image', form)).data.data.url);
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }
  return (
    <div>
      <Field label={label} hint={busy ? 'Uploading…' : hint} error={error}><input type="file" accept="image/jpeg,image/png,image/webp" className="block w-full text-sm" disabled={busy} onChange={(e) => upload(e.target.files?.[0])} /></Field>
      {value && <div className="mt-2 flex items-center gap-3"><img src={assetUrl(value)} alt="" className="h-16 w-24 rounded-lg border border-line object-cover" /><button type="button" className="btn-sm" onClick={() => onChange('')}>Remove image</button></div>}
    </div>
  );
}
