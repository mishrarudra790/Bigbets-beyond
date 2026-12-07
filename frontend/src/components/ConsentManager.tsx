import { useState } from 'react';
import { useFetch } from '../hooks/useFetch';
import { api, errorMessage, post, tokenHeader } from '../services/api';
import type { Booking, Legal } from '../types';
import { Check, ConsentSection, ConsentValues, NO_CONSENT, OPTIONAL_CONSENTS, consentPayload } from './Legal';
import { Alert, Async } from './ui';

/** On the booking page: accept updated policies, or change the optional choices. */
export default function ConsentManager({ booking, token, onSaved }: { booking: Booking; token: string; onSaved: () => void }) {
  const legal = useFetch<Legal>('/legal');
  const required = booking.consent.needsAcceptance;
  const [values, setValues] = useState<ConsentValues>({ ...NO_CONSENT, communicationConsent: booking.consent.communication, recordingConsent: booking.consent.recording });
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const url = `/registrations/${booking.registrationId}/consent`;

  async function save() {
    setResult(null);
    if (required && !(values.acceptTerms && values.acceptPrivacy)) return setTried(true);
    setBusy(true);
    try {
      if (required) await post(url, consentPayload(values, legal.data!), tokenHeader(token));
      else await api.patch(url, { communicationConsent: values.communicationConsent, recordingConsent: values.recordingConsent }, tokenHeader(token));
      setResult({ tone: 'success', text: 'Your choices have been saved.' });
      onSaved();
    } catch (e) {
      setResult({ tone: 'error', text: errorMessage(e) });
      legal.reload();
    } finally {
      setBusy(false);
    }
  }

  const button = <button type="button" className="btn-primary w-full" disabled={busy} onClick={save}>{busy ? 'Saving…' : required ? 'Accept and continue' : 'Save preferences'}</button>;

  return (
    <div className="space-y-3 border-t border-white/10 pt-5">
      {required ? (
        <Async loading={legal.loading} error={legal.error} retry={legal.reload} empty={legal.data ? false : undefined}>
          <Alert tone="info">Please review and accept the current policies before joining rooms or tables.</Alert>
          {legal.data && <ConsentSection legal={legal.data} values={values} onChange={setValues} showErrors={tried} />}
          {button}
        </Async>
      ) : (
        <details>
          <summary className="min-h-[44px] cursor-pointer py-2 font-semibold">Consent preferences</summary>
          <div className="mt-2 space-y-3">
            {OPTIONAL_CONSENTS.map(([key, title, text]) => (
              <Check key={key} title={title} checked={values[key]} onChange={(v) => setValues({ ...values, [key]: v })}>{text}</Check>
            ))}
            {button}
          </div>
        </details>
      )}
      {result && <Alert tone={result.tone}>{result.text}</Alert>}
    </div>
  );
}
