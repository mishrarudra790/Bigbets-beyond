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

/** The consent card: one tick agrees to everything listed. Nothing is pre-selected by this component. */
export function ConsentSection({ legal, values, onChange, showErrors }: { legal: Legal; values: ConsentValues; onChange: (v: ConsentValues) => void; showErrors: boolean }) {
  const [open, setOpen] = useState<PolicyType | null>(null);
  // Opens over the form so that nothing typed is lost.
  const read = (type: PolicyType, text: string) => (
    <button type="button" className={`${link} text-left`} onClick={(e) => { e.preventDefault(); setOpen(type); }}>{text}</button>
  );
  const checked = values.acceptTerms && values.acceptPrivacy && values.communicationConsent && values.recordingConsent;
  const missing = showErrors && !(values.acceptTerms && values.acceptPrivacy);
  const agree = (v: boolean) => onChange({ acceptTerms: v, acceptPrivacy: v, communicationConsent: v, recordingConsent: v });

  return (
    <fieldset className="space-y-3 rounded-2xl border border-purple2/30 bg-navy/40 p-4 sm:p-5">
      <legend className="px-2 font-display text-lg font-semibold">Terms &amp; Conditions and Consent</legend>
      <label className={`flex cursor-pointer gap-3 rounded-xl border p-4 transition hover:border-neon/60 ${missing ? 'border-red-400/60' : 'border-white/10'}`}>
        <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[#00D9FF]" checked={checked} aria-invalid={missing} onChange={(e) => agree(e.target.checked)} />
        <span className="min-w-0 text-sm">
          <span className="block font-semibold">I agree to all of the following <span aria-hidden>*</span></span>
          <ul className="mt-2 list-disc space-y-1.5 pl-5 text-soft">
            <li>I have read and agree to the {read('terms', 'Terms & Conditions')} of AI Summit 2027.</li>
            <li>I acknowledge that my personal information will be collected and processed according to the {read('privacy', 'Privacy Policy')}.</li>
            <li>{OPTIONAL_CONSENTS[0][2]}</li>
            <li>{OPTIONAL_CONSENTS[1][2]}</li>
          </ul>
          <span className="mt-2 block text-xs text-soft/80">You can change the last two choices at any time from your booking page.</span>
        </span>
      </label>
      {missing && <Alert>Please tick the box to agree to the Terms &amp; Conditions and the Privacy Policy.</Alert>}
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
