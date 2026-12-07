import { ReactNode, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Legal, Policy, PolicyType } from '../types';
import { day } from '../utils/format';
import { Alert, Modal } from './ui';

export const PAYMENT_NOTICE = 'Payment functionality is currently being prepared. Payment-related terms will be updated before paid registrations are enabled.';

/** Renders policy text ("## " headings, "- " bullets) without injecting any HTML. */
export function PolicyText({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  let bullets: string[] = [];
  const flush = () => {
    if (!bullets.length) return;
    blocks.push(<ul key={blocks.length} className="list-disc space-y-1 pl-5">{bullets.map((b, i) => <li key={i}>{b}</li>)}</ul>);
    bullets = [];
  };
  for (const line of text.split('\n').map((l) => l.trim())) {
    if (line.startsWith('- ')) {
      bullets.push(line.slice(2));
      continue;
    }
    flush();
    if (line.startsWith('## ')) blocks.push(<h3 key={blocks.length} className="pt-3 text-lg font-semibold text-ice">{line.slice(3)}</h3>);
    else if (line) blocks.push(<p key={blocks.length}>{line}</p>);
  }
  flush();
  return <div className="space-y-3 break-words text-sm leading-relaxed text-soft">{blocks}</div>;
}

export function PolicyBody({ policy, paid }: { policy: Policy; paid: boolean }) {
  return (
    <div className="space-y-4">
      <p className="text-xs text-soft">Version {policy.version} · Published {day(policy.publishedAt)}</p>
      {policy.type === 'refund' && !paid && <Alert tone="info">{PAYMENT_NOTICE}</Alert>}
      <PolicyText text={policy.content} />
      {policy.paymentContent && <PolicyText text={`## Payment terms\n${policy.paymentContent}`} />}
    </div>
  );
}

export interface ConsentValues { acceptTerms: boolean; acceptPrivacy: boolean; communicationConsent: boolean; recordingConsent: boolean }
export const NO_CONSENT: ConsentValues = { acceptTerms: false, acceptPrivacy: false, communicationConsent: false, recordingConsent: false };

export const consentPayload = (values: ConsentValues, legal: Legal) => ({
  ...values,
  termsVersion: legal.policies.terms.version,
  privacyVersion: legal.policies.privacy.version,
});

export const OPTIONAL_CONSENTS = [
  ['communicationConsent', 'Event Communication', 'I agree to receive important event-related updates, registration confirmations, schedule changes and announcements.', 'Essential messages about your registration and account are sent either way.'],
  ['recordingConsent', 'Recording and Media Consent', 'I understand that the virtual event may be recorded. I consent to the use of my participation, name, voice or video in event-related recordings and promotional materials, where applicable.', 'You can register without agreeing.'],
] as const;

export function Check({ checked, onChange, title, invalid, children }: { checked: boolean; onChange: (v: boolean) => void; title: string; invalid?: boolean; children: ReactNode }) {
  return (
    <label className={`flex cursor-pointer gap-3 rounded-xl border p-4 transition hover:border-neon/60 ${invalid ? 'border-red-400/60' : 'border-white/10'}`}>
      <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[#00D9FF]" checked={checked} aria-invalid={invalid} onChange={(e) => onChange(e.target.checked)} />
      <span className="min-w-0 text-sm">
        <span className="block font-semibold">{title}</span>
        <span className="block text-soft">{children}</span>
      </span>
    </label>
  );
}

const link = 'font-semibold text-neon underline underline-offset-2';

/** The consent card. Nothing is ever pre-selected by this component. */
export function ConsentSection({ legal, values, onChange, showErrors }: { legal: Legal; values: ConsentValues; onChange: (v: ConsentValues) => void; showErrors: boolean }) {
  const [open, setOpen] = useState<PolicyType | null>(null);
  const set = (key: keyof ConsentValues) => (v: boolean) => onChange({ ...values, [key]: v });
  // Opens over the form so that nothing typed is lost.
  const read = (type: PolicyType, text: string) => (
    <button type="button" className={link} onClick={(e) => { e.preventDefault(); setOpen(type); }}>{text}</button>
  );
  const missing = showErrors && !(values.acceptTerms && values.acceptPrivacy);

  return (
    <fieldset className="space-y-3 rounded-2xl border border-purple2/30 bg-navy/40 p-4 sm:p-5">
      <legend className="px-2 font-display text-lg font-semibold">Terms &amp; Conditions and Consent</legend>
      <p className="text-xs font-semibold uppercase tracking-widest text-neon">Required <span aria-hidden>*</span></p>
      <Check title="Terms & Conditions *" checked={values.acceptTerms} onChange={set('acceptTerms')} invalid={showErrors && !values.acceptTerms}>
        I have read and agree to the {read('terms', 'Terms & Conditions')} of AI Summit 2027.
      </Check>
      <Check title="Privacy Policy *" checked={values.acceptPrivacy} onChange={set('acceptPrivacy')} invalid={showErrors && !values.acceptPrivacy}>
        I acknowledge that my personal information will be collected and processed according to the {read('privacy', 'Privacy Policy')}.
      </Check>
      {missing && <Alert>Please accept the Terms &amp; Conditions and the Privacy Policy to continue.</Alert>}

      <p className="border-t border-white/10 pt-3 text-xs font-semibold uppercase tracking-widest text-soft">Optional</p>
      {OPTIONAL_CONSENTS.map(([key, title, text, note]) => (
        <Check key={key} title={title} checked={values[key]} onChange={set(key)}>
          {text}
          <span className="mt-1 block text-xs text-soft/80">{note}</span>
        </Check>
      ))}
      <p className="text-xs text-soft">
        See also the <Link className={link} to="/refund-policy" target="_blank">Cancellation and Refund Policy</Link> and <Link className={link} to="/disclaimer" target="_blank">Disclaimer</Link>.
      </p>

      {open && (
        <Modal title={legal.policies[open].title} onClose={() => setOpen(null)}>
          <PolicyBody policy={legal.policies[open]} paid={legal.paidRegistrationEnabled} />
          <button type="button" className="btn-primary mt-6 w-full" onClick={() => setOpen(null)}>Close</button>
        </Modal>
      )}
    </fieldset>
  );
}
