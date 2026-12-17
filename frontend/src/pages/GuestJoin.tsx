import { FormEvent, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import PhoneInput, { isValidMobile } from '../components/PhoneInput';
import { Alert, Field, Spinner } from '../components/ui';
import { api, errorMessage, get } from '../services/api';

const EMPTY = { name: '', organization: '', designation: '', country: '', biography: '', linkedin: '' };

/** The page behind the link organisers send to guests: they fill in their own profile and it goes live. */
export default function GuestJoin() {
  const { hash, pathname } = useLocation();
  const navigate = useNavigate();
  const [key] = useState(() => (hash.startsWith('#key=') ? hash.slice(5) : ''));
  const [state, setState] = useState<'checking' | 'open' | 'invalid' | 'done'>(key ? 'checking' : 'invalid');
  const [values, setValues] = useState(EMPTY);
  const [phone, setPhone] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [sameNumber, setSameNumber] = useState(false);
  const [photo, setPhoto] = useState<File | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Keep the key out of the address bar once it has been read.
  useEffect(() => { if (hash) navigate(pathname, { replace: true }); }, [hash, pathname, navigate]);
  useEffect(() => {
    if (key) get('/guest-profile', { headers: { 'X-Guest-Key': key } }).then(() => setState('open'), (e) => { setError(errorMessage(e)); setState('invalid'); });
  }, [key]);

  const set = (name: keyof typeof EMPTY) => (e: { target: { value: string } }) => setValues((v) => ({ ...v, [name]: e.target.value }));
  const wa = sameNumber ? phone : whatsapp;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (!isValidMobile(phone)) return setError('Enter a valid contact number.');
    if (!isValidMobile(wa)) return setError('Enter a valid WhatsApp number.');
    if (photo && photo.size > 2 * 1024 * 1024) return setError('The photo must be 2 MB or smaller.');
    if (!confirm) return setError('Please tick the box to confirm your details and allow them to be shown on the website.');
    setBusy(true);
    try {
      const form = new FormData();
      Object.entries({ ...values, phone, whatsapp: wa, confirm: 'true' }).forEach(([n, v]) => form.append(n, v));
      if (photo) form.append('photo', photo);
      await api.post('/guest-profile', form, { headers: { 'X-Guest-Key': key } });
      setState('done');
      window.scrollTo(0, 0);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="container-x max-w-3xl py-10 sm:py-14">
      <p className="eyebrow">Guest profile</p>
      <h1 className="h-section mb-6">Tell us about yourself</h1>

      {state === 'checking' && <Spinner />}
      {state === 'invalid' && <Alert>{error || 'This link is incomplete. Open the full link the organisers sent you.'}</Alert>}
      {state === 'done' && (
        <div className="space-y-4">
          <Alert tone="success">Thank you, {values.name}. Your profile is saved and is now live on the website.</Alert>
          <Link to="/#speakers" className="btn-primary">See the guests</Link>
        </div>
      )}
      {state === 'open' && (
        <form onSubmit={submit} className="glass grid gap-4 p-5 sm:grid-cols-2 sm:p-8">
          <Field label="Full name"><input className="input" required minLength={2} maxLength={100} autoComplete="name" value={values.name} onChange={set('name')} /></Field>
          <Field label="Company"><input className="input" required maxLength={150} autoComplete="organization" value={values.organization} onChange={set('organization')} /></Field>
          <Field label="Designation"><input className="input" required maxLength={150} autoComplete="organization-title" value={values.designation} onChange={set('designation')} /></Field>
          <Field label="Country"><input className="input" required minLength={2} maxLength={80} autoComplete="country-name" value={values.country} onChange={set('country')} /></Field>
          <div className="sm:col-span-2">
            <Field label="Profile (a short introduction)" hint="At least 20 characters. This is shown on the website.">
              <textarea className="input" rows={5} required minLength={20} maxLength={3000} value={values.biography} onChange={set('biography')} />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Photo (optional)" hint="JPG, PNG or WEBP, up to 2 MB.">
              <input type="file" accept="image/jpeg,image/png,image/webp" className="block w-full text-sm" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} />
            </Field>
          </div>
          <PhoneInput label="Contact number" value={phone} onChange={setPhone} />
          {sameNumber
            ? <div><p className="label">WhatsApp number</p><p className="py-2 text-sm text-soft">Same as your contact number.</p></div>
            : <PhoneInput label="WhatsApp number" value={whatsapp} onChange={setWhatsapp} />}
          <label className="flex items-center gap-2 text-sm text-soft sm:col-span-2">
            <input type="checkbox" className="h-4 w-4 accent-[#00D9FF]" checked={sameNumber} onChange={(e) => setSameNumber(e.target.checked)} />
            My WhatsApp number is the same as my contact number
          </label>
          <div className="sm:col-span-2">
            <Field label="LinkedIn profile (optional)"><input className="input" type="url" placeholder="https://www.linkedin.com/in/you" value={values.linkedin} onChange={set('linkedin')} /></Field>
          </div>
          <label className="flex items-start gap-3 text-sm sm:col-span-2">
            <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[#00D9FF]" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} />
            <span>I confirm that all the details I have shared are correct, and I am comfortable for them to be shown live on this website. My contact and WhatsApp numbers are seen only by the organisers.</span>
          </label>
          {error && <div className="sm:col-span-2"><Alert>{error}</Alert></div>}
          <div className="sm:col-span-2"><button className="btn-primary w-full sm:w-auto" disabled={busy || !confirm}>{busy ? 'Saving…' : 'Save my profile'}</button></div>
        </form>
      )}
    </div>
  );
}
