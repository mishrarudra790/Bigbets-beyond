import { FormEvent, ReactNode, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AdSlot } from '../components/ads/AdView';
import { SmartLink } from '../components/lobby/SectionCard';
import Ticker from '../components/lobby/Ticker';
import { consentPayload } from '../components/Legal';
import PasswordInput from '../components/PasswordInput';
import PhoneInput, { isValidMobile } from '../components/PhoneInput';
import { Countdown } from '../components/sections/Hero';
import TimeZoneSelect from '../components/TimeZoneSelect';
import { Alert, ArrowOut, Avatar, Fancy, Field, SectionHead, Spinner } from '../components/ui';
import { TempEvent, useSite } from '../context/SiteContext';
import { useFetch } from '../hooks/useFetch';
import { assetUrl, errorMessage, eventPass, keepEventPass, post } from '../services/api';
import type { Legal } from '../types';
import { day, shortDay, time, timeRange, useZone, zoneName } from '../utils/format';

const FORMAT = { virtual: 'Virtual', 'in-person': 'In person', hybrid: 'Hybrid' } as const;
function duration(from: string, to: string) {
  const minutes = Math.round((Date.parse(to) - Date.parse(from)) / 60_000);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h && `${h} hour${h === 1 ? '' : 's'}`, m && `${m} minutes`].filter(Boolean).join(' ');
}

/** The page of the temporary event that is live, in the website's own style. */
export default function TempEventPage({ event: e }: { event: TempEvent }) {
  const zone = useZone();
  const { site } = useSite();
  const show = e.visibility;
  const pass = eventPass(e.slug);

  useEffect(() => {
    const key = `event-view-${e.slug}`;
    if (site.preview) return;
    try { if (sessionStorage.getItem(key)) return; sessionStorage.setItem(key, '1'); } catch { /* counted once per page load instead */ }
    post(`/events/${e.slug}/view`).catch(() => undefined);
  }, [e.slug, site.preview]);

  const open = e.registration?.state === 'open';
  const action = pass ? { to: `/events/${e.slug}/pass/${pass.code}`, text: 'Open my registration' }
    : e.ctaUrl ? { to: e.ctaUrl, text: e.ctaText }
    : open ? { to: '/#register', text: e.ctaText } : null;
  const details = [
    ['Date', day(e.startTime, zone)],
    ['Time', `${timeRange(e.startTime, e.endTime, zone)} (${duration(e.startTime, e.endTime)})`],
    ['Format', [FORMAT[e.format], e.platform].filter(Boolean).join(' · ')],
    ...(e.venue ? [['Venue', e.venue]] : []),
    ...(e.audience ? [['Who it is for', e.audience]] : []),
    ...(e.formatNote ? [['How it works', e.formatNote]] : []),
  ];

  // Speakers and the guest list are one list in the admin, split by how each person is listed there.
  const people = [
    { id: 'speakers', eyebrow: 'On stage', title: 'Speakers', list: e.speakers.filter((s) => s.kind !== 'guest') },
    { id: 'guests', eyebrow: 'Joining us', title: 'Guest list', list: e.speakers.filter((s) => s.kind === 'guest') },
  ];
  // With no announcements written yet, the strip says what is already known.
  const updates = e.ticker.length ? e.ticker : [
    { text: `${e.name}: ${day(e.startTime, zone)}, ${time(e.startTime, zone)} ${zoneName(e.startTime, zone)}`, url: '' },
    ...(open ? [{ text: 'Registration is open', url: '/#register' }] : []),
  ];

  return (
    <>
      {show.hero && (
        <section id="home" className="aurora relative overflow-hidden">
          <div className="container-x py-10 sm:py-14 lg:py-16">
            <div className={e.banner ? 'grid items-center gap-10 lg:grid-cols-[1.1fr_1fr]' : ''}>
              <div>
                {e.organizer && <p className="eyebrow">Organized by {e.organizer}</p>}
                <h1 className="h-display break-words"><Fancy text={e.title} /></h1>
                {e.subtitle && <p className="mt-6 max-w-xl text-lg leading-relaxed text-soft sm:text-xl">{e.subtitle}</p>}
                <p className="mt-6 text-lg font-medium text-ice">{day(e.startTime, zone)}</p>
                <p className="mt-1 text-soft">{timeRange(e.startTime, e.endTime, zone)} · {[FORMAT[e.format], e.platform].filter(Boolean).join(', ')}</p>
                <TimeZoneSelect className="mt-3" />
                {action && <div className="mt-8"><SmartLink to={action.to} className="btn-white">{action.text}<ArrowOut /></SmartLink></div>}
              </div>
              {e.banner ? <img src={assetUrl(e.banner)} alt="" width={1280} height={720} {...{ fetchpriority: 'high' }} decoding="async" className="aspect-video w-full rounded-3xl border border-line/70 object-cover" /> : null}
            </div>
            {show.countdown && (
              <div className="mt-10 lg:mt-12">
                {e.completed ? <p className="text-center font-display text-xl text-neon">This event has ended</p> : (
                  <Countdown to={e.startTime} end={e.endTime} label={`Starts in`} over="This event has ended" live={
                    <div role="status" className="glass mx-auto max-w-3xl px-4 py-8 text-center">
                      <p className="font-display text-2xl font-bold sm:text-4xl">The event is live now</p>
                      {pass && <Link to={`/events/${e.slug}/pass/${pass.code}`} className="btn-primary mt-5 sm:px-10">Join the event</Link>}
                    </div>} />
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {show.ticker && <div className="container-x py-5"><Ticker title="Live Updates" speed={60} items={updates} /></div>}
      {show.ads && <AdSlot placement="banner" className="container-x py-5 sm:py-6" />}

      <section id="event" className="section">
        <div className="container-x">
          <SectionHead eyebrow={e.name === e.title ? 'About this event' : e.name} title={show.hero ? 'What to expect' : e.title} text={e.description || undefined} />
          <dl className="rows">
            {details.map(([k, v]) => (
              <div key={k} className="grid gap-1 border-b border-[#b8d6ff30] py-5 md:grid-cols-[28%_1fr] md:gap-8"><dt className="text-soft">{k}</dt><dd className="break-words text-lg text-ice">{v}</dd></div>
            ))}
          </dl>
        </div>
      </section>

      {show.speakers && people.map(({ id, eyebrow, title, list }) => (
        <section key={id} id={id} className={`section ${id === 'speakers' ? 'section-alt' : ''}`}>
          <div className="container-x">
            <SectionHead eyebrow={eyebrow} title={title} />
            {!list.length ? <p className="glass px-5 py-8 text-center text-soft">{title} will be announced soon.</p> : (
            <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {list.map((s, i) => (
                <li key={`${s.name}-${i}`} className="glass flex flex-col overflow-hidden">
                  <Avatar name={s.name} image={s.image} className="aspect-[4/3] w-full" />
                  <div className="flex flex-1 flex-col p-5">
                    <h3 className="text-lg font-semibold">{s.name}</h3>
                    {s.role && <p className="text-sm text-soft">{s.role}</p>}
                    {s.organization && <p className="text-sm text-neon">{s.organization}</p>}
                    {s.biography && <p className="mt-3 whitespace-pre-line text-sm text-soft">{s.biography}</p>}
                    {s.linkedin && <a href={s.linkedin} target="_blank" rel="noopener noreferrer" className="mt-auto inline-flex min-h-[44px] items-center text-sm text-soft hover:text-neon">LinkedIn ↗</a>}
                  </div>
                </li>
              ))}
            </ul>
            )}
          </div>
        </section>
      ))}

      {show.agenda && (
        <section id="agenda" className="section">
          <div className="container-x">
            <SectionHead eyebrow={day(e.startTime, zone)} title="Agenda" />
            {!e.agenda.length && <p className="glass px-5 py-8 text-center text-soft">The agenda will be published soon.</p>}
            <ol className={e.agenda.length ? 'rows' : ''}>
              {e.agenda.map((a, i) => (
                <li key={i} className="grid gap-2 border-b border-[#b8d6ff30] py-7 md:grid-cols-[28%_1fr] md:gap-8">
                  <div><p className="row-title text-neon">{time(a.startTime, zone)} – {time(a.endTime, zone)}</p><p className="mt-1 text-sm text-soft">{shortDay(a.startTime, zone)} · {zoneName(a.startTime, zone)}</p></div>
                  <div><h3 className="row-title">{a.title}</h3>{a.speaker && <p className="mt-1.5 text-ice">{a.speaker}</p>}{a.description && <p className="mt-2 max-w-3xl whitespace-pre-line text-soft">{a.description}</p>}</div>
                </li>
              ))}
            </ol>
          </div>
        </section>
      )}

      {e.features.length > 0 && (
        <section id="features" className="section">
          <div className="container-x">
            <SectionHead eyebrow="During the event" title="Take part" />
            <ul className={`grid gap-5 ${e.features.length > 1 ? 'md:grid-cols-2' : ''}`}>
              {e.features.map((f) => (
                <li key={f.key} className="glass p-7 sm:p-9">
                  <h3 className="row-title">{f.title}</h3>
                  {f.text && <p className="mt-2 whitespace-pre-line text-soft">{f.text}</p>}
                  {f.url && <SmartLink to={f.url} className="btn-ghost mt-5">{f.buttonText || 'Open'}<ArrowOut /></SmartLink>}
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {show.sponsorships && e.sponsors.length > 0 && (
        <section id="sponsors" className="section">
          <div className="container-x">
            <SectionHead eyebrow="Partners" title="Supported by" />
            <ul className="grid grid-cols-2 gap-5 md:grid-cols-4">
              {e.sponsors.map((s, i) => {
                const card: ReactNode = <>{s.logo && <img src={assetUrl(s.logo)} alt="" loading="lazy" className="mx-auto mb-3 h-16 w-full rounded-lg bg-white object-contain p-2" />}<b className="block break-words">{s.name}</b>{s.category && <span className="text-sm text-soft">{s.category}</span>}</>;
                return <li key={`${s.name}-${i}`} className="glass p-5 text-center">{s.website ? <a href={s.website} target="_blank" rel="noopener noreferrer sponsored" className="block hover:text-neon">{card}</a> : card}</li>;
              })}
            </ul>
          </div>
        </section>
      )}

      {show.registration && e.registration && (
        <section id="register" className="section section-alt">
          <div className="container-x">
            {pass ? (
              <div className="glass mx-auto max-w-xl p-7 text-center sm:p-9"><h2 className="row-title">You have registered</h2><p className="mt-2 text-soft">Your personal page has the joining details.</p><Link to={`/events/${e.slug}/pass/${pass.code}`} className="btn-primary mt-6">Open my registration</Link></div>
            ) : open ? <EventForm event={e} preview={site.preview} /> : (
              <div className="glass mx-auto max-w-xl p-7 text-center sm:p-9">
                <h2 className="row-title">{e.registration.state === 'soon' ? 'Registration opens soon' : e.registration.state === 'full' ? 'This event is full' : 'Registration is closed'}</h2>
                {e.registration.state === 'soon' && e.registration.opensAt && <p className="mt-2 text-soft">It opens on {day(e.registration.opensAt, zone)} at {time(e.registration.opensAt, zone)} {zoneName(e.registration.opensAt, zone)}.</p>}
              </div>
            )}
          </div>
        </section>
      )}
    </>
  );
}

const LABELS: Record<string, [string, string]> = { country: ['Country', 'country-name'], organization: ['Organization', 'organization'], designation: ['Designation', 'organization-title'] };

function EventForm({ event: e, preview }: { event: TempEvent; preview: boolean }) {
  const { fields, categories, questions, approval } = e.registration!;
  const legal = useFetch<Legal>('/legal');
  const navigate = useNavigate();
  const [values, setValues] = useState<Record<string, string>>({});
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [agree, setAgree] = useState(false);
  const [updates, setUpdates] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k: string, v: string) => setValues((x) => ({ ...x, [k]: v }));
  const val = (k: string) => (values[k] ?? '').trim();
  const asked = (k: string) => fields[k] === 'required' || fields[k] === 'optional';
  const name = (text: string, required: boolean) => (required ? text : `${text} (optional)`);

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    const found: Record<string, string> = {};
    if (val('fullName').length < 2) found.fullName = 'Enter your full name';
    if (!/^\S+@\S+\.\S+$/.test(val('email'))) found.email = 'Enter a valid email';
    if ((values.password ?? '').length < 8) found.password = 'Use at least 8 characters';
    for (const k of Object.keys(fields)) if (fields[k] === 'required' && !val(k)) found[k] = 'Required';
    if (asked('mobile') && val('mobile') && !isValidMobile(val('mobile'))) found.mobile = 'Enter a valid mobile number';
    for (const q of questions) if (q.required && !answers[q.id]?.trim()) found[q.id] = 'Required';
    if (!agree) found.agree = 'Please accept the Terms & Conditions and Privacy Policy to continue.';
    setErrors(found);
    if (Object.keys(found).length || !legal.data) return;
    setBusy(true);
    setError('');
    try {
      const sent = Object.fromEntries(['fullName', 'email', ...Object.keys(fields).filter(asked)].map((k) => [k, val(k)]));
      const r = await post<{ code: string; token: string }>(`/events/${e.slug}/registrations`, { ...sent, password: values.password, answers, ...consentPayload({ acceptTerms: true, acceptPrivacy: true, communicationConsent: updates, recordingConsent: false }, legal.data) });
      keepEventPass(e.slug, r);
      navigate(`/events/${e.slug}/pass/${r.code}`);
    } catch (err: any) {
      if (err?.response?.data?.error?.code === 'POLICY_UPDATED') legal.reload();
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <form noValidate onSubmit={submit} className="reg-card mx-auto w-full max-w-xl" aria-label={`Register for ${e.name}`}>
      <div className="mb-7"><p className="eyebrow">Registration</p><h2 className="h-section"><Fancy text="Save your place" dot={false} /></h2>{approval && <p className="mt-3 text-soft">The organisers review each registration and email you when it is approved.</p>}</div>
      <div className="space-y-3.5">
        <Field label="Full name" error={errors.fullName}><input className="input" autoComplete="name" maxLength={100} value={values.fullName ?? ''} onChange={(x) => set('fullName', x.target.value)} aria-invalid={Boolean(errors.fullName)} /></Field>
        <Field label="Email address" error={errors.email}><input className="input" type="email" autoComplete="email" value={values.email ?? ''} onChange={(x) => set('email', x.target.value)} aria-invalid={Boolean(errors.email)} /></Field>
        <Field label="Password (8+ characters)" hint="You log in with it. Registered with us before? Use that password." error={errors.password}><PasswordInput autoComplete="new-password" maxLength={72} value={values.password ?? ''} onChange={(x) => set('password', x.target.value)} aria-invalid={Boolean(errors.password)} /></Field>
        {asked('category') && (
          <Field label={name('I am a…', fields.category === 'required')} error={errors.category}>
            <select className="input" value={values.category ?? ''} onChange={(x) => set('category', x.target.value)} aria-invalid={Boolean(errors.category)}><option value="">Select…</option>{categories.map((c) => <option key={c}>{c}</option>)}</select>
          </Field>
        )}
        {asked('mobile') && <PhoneInput value={values.mobile ?? ''} onChange={(v) => set('mobile', v)} error={errors.mobile} label={name('Mobile number', fields.mobile === 'required')} />}
        {Object.entries(LABELS).filter(([k]) => asked(k)).map(([k, [text, auto]]) => (
          <Field key={k} label={name(text, fields[k] === 'required')} error={errors[k]}><input className="input" autoComplete={auto} maxLength={k === 'country' ? 80 : 150} value={values[k] ?? ''} onChange={(x) => set(k, x.target.value)} aria-invalid={Boolean(errors[k])} /></Field>
        ))}
        {questions.map((q) => (
          <Field key={q.id} label={name(q.label, q.required)} error={errors[q.id]}>
            {q.type === 'choice'
              ? <select className="input" value={answers[q.id] ?? ''} onChange={(x) => setAnswers((a) => ({ ...a, [q.id]: x.target.value }))}><option value="">Select…</option>{q.options.map((o) => <option key={o}>{o}</option>)}</select>
              : <textarea className="input" rows={3} maxLength={1000} value={answers[q.id] ?? ''} onChange={(x) => setAnswers((a) => ({ ...a, [q.id]: x.target.value }))} />}
          </Field>
        ))}
      </div>
      <div className="mt-4 space-y-2">
        <label className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 text-sm ${errors.agree ? 'border-red-400/70' : 'border-line'}`}>
          <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[#2057A6]" checked={agree} onChange={(x) => setAgree(x.target.checked)} aria-invalid={Boolean(errors.agree)} />
          <span>I agree to the <Link to="/terms" target="_blank" rel="noopener noreferrer" className="font-semibold text-neon underline underline-offset-2">Terms &amp; Conditions</Link> and <Link to="/privacy" target="_blank" rel="noopener noreferrer" className="font-semibold text-neon underline underline-offset-2">Privacy Policy</Link>.</span>
        </label>
        {errors.agree && <p role="alert" className="text-xs text-red-700">{errors.agree}</p>}
        <label className="flex cursor-pointer items-start gap-3 px-3 text-xs text-soft"><input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-[#2057A6]" checked={updates} onChange={(x) => setUpdates(x.target.checked)} /><span>Send me event updates and announcements (optional)</span></label>
      </div>
      {(error || legal.error) && <div className="mt-4"><Alert>{error || legal.error}</Alert></div>}
      <button className="btn-primary mt-5 min-h-[50px] w-full text-base" disabled={busy || !legal.data || preview}>{preview ? 'Preview only' : busy ? 'Please wait…' : 'Register'}</button>
      {legal.loading && !legal.data && <Spinner />}
    </form>
  );
}
