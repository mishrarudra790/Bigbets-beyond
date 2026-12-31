import { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useParams } from 'react-router-dom';
import { useFetch } from '../../hooks/useFetch';
import { errorMessage, eventPass, keepEventPass, post, saveBooking, savedBookings, tokenHeader } from '../../services/api';
import type { Legal } from '../../types';
import { consentPayload } from '../Legal';
import { Alert, ArrowOut, Fancy, Spinner } from '../ui';

/** Leads a booking holder to their ticket for the event on the website, taking their place first if they have none. */
export default function EventTicket({ slug, name }: { slug: string; name: string }) {
  const { id = '' } = useParams();
  const { hash } = useLocation();
  const [token] = useState(() => (hash.startsWith('#token=') ? hash.slice(7) : savedBookings()[id] || ''));
  const [pass, setPass] = useState(() => eventPass(slug));
  const [looking, setLooking] = useState(Boolean(token) && !pass);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const legal = useFetch<Legal>('/legal');

  async function ask(accept: object) {
    const r = await post<{ code: string; token: string }>(`/events/${slug}/from-booking`, { registrationId: id, ...accept }, tokenHeader(token));
    if (r.code) { keepEventPass(slug, r); setPass(r); }
  }
  useEffect(() => {
    if (hash.startsWith('#token=')) saveBooking(id, token);
    if (looking) ask({}).catch((e) => setError(errorMessage(e))).finally(() => setLooking(false));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (pass) return <Navigate to={`/events/${slug}/pass/${pass.code}`} replace />;
  if (looking) return <Spinner />;

  async function register() {
    if (!legal.data) return;
    setBusy(true);
    setError('');
    try {
      await ask(consentPayload({ acceptTerms: true, acceptPrivacy: true, communicationConsent: false, recordingConsent: false }, legal.data));
    } catch (e) {
      setError(errorMessage(e));
    }
    setBusy(false);
  }

  return (
    <div className="container-x max-w-xl py-14">
      <p className="eyebrow">Your ticket</p>
      <h1 className="h-section break-words"><Fancy text={name} /></h1>
      <div className="glass mt-6 space-y-4 p-6">
        {token ? (
          <>
            <p className="text-soft">Get your free ticket for this event with the details you have already given us.</p>
            <label className="flex cursor-pointer items-start gap-3 text-sm">
              <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[#2057A6]" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
              <span>I agree to the <Link to="/terms" target="_blank" className="font-semibold text-neon underline">Terms &amp; Conditions</Link> and <Link to="/privacy" target="_blank" className="font-semibold text-neon underline">Privacy Policy</Link>.</span>
            </label>
            {error && <Alert>{error}</Alert>}
            <button type="button" className="btn-primary w-full" disabled={!agree || busy || !legal.data} onClick={register}>{busy ? 'Please wait…' : <>Get my ticket<ArrowOut /></>}</button>
            <Link className="block text-center text-sm text-neon underline" to="/#register">Use the registration form instead</Link>
          </>
        ) : (
          <>
            <p className="text-soft">Log in to see your ticket.</p>
            <Link className="btn-primary w-full" to="/login">Log in<ArrowOut /></Link>
          </>
        )}
      </div>
    </div>
  );
}
