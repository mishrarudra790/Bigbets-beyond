import { BASE } from '../../services/base';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PageHead } from '../../components/admin';
import { Alert, Field, Spinner } from '../../components/ui';
import { api, errorMessage } from '../../services/api';

interface Hero { kicker: string; subKicker: string; line1: string; line2: string; description: string; registerText: string; registerUrl: string; exploreText: string; exploreUrl: string; countdownLabel: string; animation: boolean }
interface Config { hero: Hero; sections: { key: string; visible: boolean }[] }

const NAMES: Record<string, string> = {
  presenting: 'Presenting & Diamond Partners', stage: 'Main Stage with side advertisements', banner: 'Horizontal advertisement banner', lobby: 'Small Rooms and Startup Zone',
  ticker: 'Live Updates ticker', partners: 'Official Partners', featured: 'Featured at BEYOND', about: 'About the Summit', speakers: 'Guests & Speakers', agenda: 'Event Agenda',
  rooms: 'Virtual Rooms', faqs: 'FAQs', contact: 'Contact',
};

/** Homepage Management: the hero wording, the lotus animation and the order of the sections. */
export default function HomepageAdmin() {
  const [draft, setDraft] = useState<Config | null>(null);
  const [published, setPublished] = useState<Config | null>(null);
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api.get('/admin/homepage').then((r) => { setDraft(r.data.data.draft); setPublished(r.data.data.published); }, (e) => setNotice({ tone: 'error', text: errorMessage(e) }));
  }, []);
  if (!draft) return notice ? <Alert>{notice.text}</Alert> : <Spinner />;

  const hero = (patch: Partial<Hero>) => { setNotice(null); setDraft({ ...draft, hero: { ...draft.hero, ...patch } }); };
  const move = (i: number, by: number) => {
    const sections = [...draft.sections];
    const [s] = sections.splice(i, 1);
    sections.splice(i + by, 0, s);
    setNotice(null);
    setDraft({ ...draft, sections });
  };
  const toggle = (i: number) => { setNotice(null); setDraft({ ...draft, sections: draft.sections.map((s, j) => (j === i ? { ...s, visible: !s.visible } : s)) }); };
  const changed = JSON.stringify(draft) !== JSON.stringify(published);

  async function save(publish: boolean) {
    setBusy(true);
    setNotice(null);
    try {
      const d = (await api.put(`/admin/homepage${publish ? '?publish=true' : ''}`, draft)).data.data;
      setDraft(d.draft);
      setPublished(d.published);
      setNotice({ tone: 'success', text: publish ? 'Published. Visitors see it within a minute, without a reload.' : 'Draft saved. Visitors still see the published version.' });
    } catch (e) { setNotice({ tone: 'error', text: errorMessage(e) }); } finally { setBusy(false); }
  }
  const text = (label: string, name: keyof Hero, max = 80, hint?: string) => (
    <Field label={label} hint={hint}><input className="input" maxLength={max} value={draft.hero[name] as string} onChange={(e) => hero({ [name]: e.target.value })} /></Field>
  );

  return (
    <div>
      <PageHead title="Homepage Management" />
      <div className="grid gap-6 xl:grid-cols-2">
        <div className="glass space-y-4 p-5">
          <h2 className="text-lg font-semibold">Hero section</h2>
          {text('Small heading', 'kicker', 60)}
          {text('Line under it', 'subKicker', 80)}
          {text('Headline, first line', 'line1', 60)}
          {text('Headline, second line (highlighted)', 'line2', 60)}
          <Field label="Description"><textarea className="input" rows={3} maxLength={300} value={draft.hero.description} onChange={(e) => hero({ description: e.target.value })} /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            {text('Register button text', 'registerText', 30)}
            {text('Register button link', 'registerUrl', 300, 'A page such as /register, or an https:// address')}
            {text('Second button text', 'exploreText', 30)}
            {text('Second button link', 'exploreUrl', 300)}
          </div>
          {text('Countdown label', 'countdownLabel', 60)}
          <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-[#2057A6]" checked={draft.hero.animation} onChange={(e) => hero({ animation: e.target.checked })} /><span>Show the animated lotus, globe and orbit rings<span className="block text-xs text-soft">Off shows the lotus logo only. The logo itself never changes.</span></span></label>
          <p className="rounded-lg bg-ice/[0.04] p-3 text-xs text-soft">The event date, time and countdown come from <Link className="text-neon underline" to="/admin/dashboard/event-time">Event Date &amp; Time</Link>. Change them there; nothing is typed in here.</p>
        </div>

        <div className="glass space-y-3 p-5">
          <h2 className="text-lg font-semibold">Homepage section order</h2>
          <p className="text-sm text-soft">The hero and countdown always come first. Move the sections below it, or hide the ones you do not want.</p>
          <ol className="space-y-2">
            {draft.sections.map((s, i) => (
              <li key={s.key} className={`flex items-center gap-2 rounded-xl border border-line/70 bg-slate2 px-3 py-2 ${s.visible ? '' : 'opacity-60'}`}>
                <span className="w-6 text-center text-xs font-semibold text-soft">{i + 1}</span>
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{NAMES[s.key] ?? s.key}</span>
                <button type="button" className="btn-sm !min-h-[32px] !px-2" disabled={i === 0} aria-label={`Move ${NAMES[s.key]} up`} onClick={() => move(i, -1)}>↑</button>
                <button type="button" className="btn-sm !min-h-[32px] !px-2" disabled={i === draft.sections.length - 1} aria-label={`Move ${NAMES[s.key]} down`} onClick={() => move(i, 1)}>↓</button>
                <button type="button" className="btn-sm !min-h-[32px]" aria-pressed={s.visible} onClick={() => toggle(i)}>{s.visible ? 'Hide' : 'Show'}</button>
              </li>
            ))}
          </ol>
        </div>
      </div>
      <div className="mt-6 space-y-3">
        {changed && <p className="text-xs font-semibold text-amber-700">You have changes that are not published yet.</p>}
        {notice && <Alert tone={notice.tone === 'success' ? 'success' : undefined}>{notice.text}</Alert>}
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-ghost" disabled={busy} onClick={() => save(false)}>Save draft</button>
          <button type="button" className="btn-primary" disabled={busy} onClick={() => save(true)}>Publish</button>
          <a className="btn-sm" href={`${BASE}/`} target="_blank" rel="noopener noreferrer">View website ↗</a>
        </div>
      </div>
    </div>
  );
}
