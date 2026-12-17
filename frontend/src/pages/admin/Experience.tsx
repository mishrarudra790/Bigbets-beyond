import { FormEvent, useState } from 'react';
import { EntityForm, FieldDef, PageHead } from '../../components/admin';
import { AccessBadge, ExperienceCardData, ICON_PATHS } from '../../components/experience';
import { Alert, Field, Spinner } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useFetch } from '../../hooks/useFetch';
import { api, errorMessage } from '../../services/api';
import { eventZone } from '../../utils/format';

type Section = ExperienceCardData & { url: string; status: string; visible: boolean };
interface Invite { _id: string; email: string; name: string; hasAccount: boolean; link: string }

const option = (value: string, label: string) => ({ value, label });

/** Super Admin only: what each summit experience says, where it leads and who may enter. */
export default function ExperienceAdmin() {
  const { user } = useAuth();
  const list = useFetch<Section[]>('/admin/experience');
  const [selected, setSelected] = useState('stage');
  const [saved, setSaved] = useState(0);
  if (user && user.role !== 'superadmin') return <Alert>Only the Super Admin can manage summit experiences.</Alert>;
  if (!list.data) return list.error ? <Alert>{list.error}</Alert> : <Spinner />;
  const section = list.data.find((s) => s.key === selected) ?? list.data[0];

  const fields: FieldDef[] = [
    { name: 'title', label: 'Section title', required: true },
    { name: 'description', label: 'Description', type: 'textarea', required: true },
    { name: 'buttonText', label: 'Button text', required: true },
    { name: 'access', label: 'Access permission', type: 'select', options: [option('public', 'Public Access'), option('registered', 'Registered Users Only'), option('ticket', 'Ticket Holders Only'), option('invite', 'Invite Only')] },
    { name: 'status', label: 'Status', type: 'select', options: [option('auto', 'Automatic (follow the opening and closing times)'), option('upcoming', 'Upcoming'), option('live', 'Live'), option('closed', 'Closed'), option('disabled', 'Disabled (temporarily)')] },
    { name: 'opensAt', label: 'Opening date and time (optional)', type: 'datetime' },
    { name: 'closesAt', label: 'Closing date and time (optional)', type: 'datetime' },
    { name: 'url', label: 'Destination link', hint: 'An https address, or a page of this website such as /virtual-rooms?tab=main' },
    { name: 'icon', label: 'Icon', type: 'select', options: Object.keys(ICON_PATHS).map((k) => option(k, k.charAt(0).toUpperCase() + k.slice(1))) },
    { name: 'image', label: 'Background image (optional)', type: 'image' },
    { name: 'order', label: 'Display order', type: 'number', min: 0, max: 100 },
    { name: 'visible', label: 'Show this section on the website', type: 'checkbox' },
  ];

  return (
    <>
      <PageHead title="Summit Experience & Access Management">{null}</PageHead>
      <p className="mb-5 max-w-3xl text-sm text-soft">Choose a section. Saving publishes it at once. Times are in the event time zone ({eventZone()}).</p>
      <div className="mb-6 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {list.data.map((s) => (
          <button key={s.key} type="button" aria-pressed={s.key === section.key} onClick={() => { setSelected(s.key); setSaved(0); }} className={`glass flex flex-col items-start gap-2 p-3 text-left ${s.key === section.key ? '!border-neon' : ''}`}>
            <span className="font-semibold">{s.order}. {s.title}</span>
            <span className="flex flex-wrap items-center gap-2"><AccessBadge access={s.access} state={s.state} />{!s.visible && <span className="text-xs text-amber-300">Hidden</span>}</span>
          </button>
        ))}
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <section className="glass h-fit p-5">
          <h2 className="mb-4 font-semibold">{section.title}</h2>
          <EntityForm key={`${section.key}-${saved}`} fields={fields} source={section} submitLabel="Save and publish"
            onSubmit={async (data) => { await api.put(`/admin/experience/${section.key}`, data); await list.refresh(); setSaved(Date.now()); }} />
          {saved > 0 && <div className="mt-3"><Alert tone="success">Saved. The website updates within half a minute.</Alert></div>}
        </section>
        <Invites key={section.key} sectionKey={section.key} />
      </div>
    </>
  );
}

function Invites({ sectionKey }: { sectionKey: string }) {
  const base = `/admin/experience/${sectionKey}/invites`;
  const invites = useFetch<Invite[]>(base);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [sendEmail, setSendEmail] = useState(true);
  const [note, setNote] = useState('');

  async function run(action: () => Promise<string>) {
    setNote('');
    try {
      setNote(await action());
      await invites.refresh();
    } catch (e) {
      setNote(errorMessage(e));
    }
  }
  function add(e: FormEvent) {
    e.preventDefault();
    run(async () => {
      const mail = (await api.post(base, { email, name, sendEmail })).data.data.mail;
      setEmail('');
      setName('');
      return mail === 'sent' ? 'Invitation emailed.' : mail === null ? 'Added. Copy the link and send it to them.' : 'Added, but the email could not be sent. Copy the link and send it yourself.';
    });
  }

  return (
    <section className="glass h-fit space-y-4 p-5">
      <div>
        <h2 className="font-semibold">Individual access and invitations</h2>
        <p className="mt-1 text-sm text-soft">People listed here may enter this section whatever its access permission, while it is open. An existing account with the same email can simply sign in; anyone else uses their personal link.</p>
      </div>
      <form onSubmit={add} className="space-y-3">
        <Field label="Email address"><input type="email" required className="input" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label="Name (optional)"><input className="input" maxLength={100} value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-[#00D9FF]" checked={sendEmail} onChange={(e) => setSendEmail(e.target.checked)} />Email the invitation now</label>
        <button className="btn-primary">Invite</button>
      </form>
      {note && <p role="status" className="text-sm text-neon">{note}</p>}
      {invites.error && <Alert>{invites.error}</Alert>}
      {invites.data?.length === 0 && <p className="text-sm text-soft">Nobody has been invited to this section yet.</p>}
      <ul className="space-y-2">
        {invites.data?.map((i) => (
          <li key={i._id} className="rounded-lg border border-white/10 p-3 text-sm">
            <p className="break-all font-medium">{i.name ? `${i.name} · ` : ''}{i.email}</p>
            <p className="text-xs text-soft">{i.hasAccount ? 'Has an account' : 'Uses the invitation link'}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" className="btn-sm" onClick={() => navigator.clipboard.writeText(i.link).then(() => setNote('Link copied.'), () => window.prompt('Copy this link', i.link))}>Copy link</button>
              <button type="button" className="btn-sm" onClick={() => run(async () => ((await api.post(`${base}/${i._id}/send`)).data.data.mail === 'sent' ? 'Invitation emailed.' : 'The email could not be sent. Copy the link instead.'))}>Email</button>
              <button type="button" className="btn-sm" onClick={() => window.confirm(`Remove the invitation for ${i.email}?`) && run(async () => { await api.delete(`${base}/${i._id}`); return 'Invitation removed.'; })}>Remove</button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
