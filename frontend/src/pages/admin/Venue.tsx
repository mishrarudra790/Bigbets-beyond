import { BASE } from '../../services/base';
import { useState } from 'react';
import { PageHead } from '../../components/admin';
import { Alert, Spinner } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useFetch } from '../../hooks/useFetch';
import { api, errorMessage } from '../../services/api';

interface VenueSwitch { enabled: boolean; changedBy: string; changedAt: string | null }

/** Super Admin only: shows the 3D venue on the homepage, or puts the standard opening section back. */
export default function VenueAdmin() {
  const { user } = useAuth();
  const { data, error, reload } = useFetch<VenueSwitch>('/admin/venue');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState('');
  if (user && user.role !== 'superadmin') return <Alert>Only the Super Admin can turn the 3D design on or off.</Alert>;
  if (error) return <Alert>{error}</Alert>;
  if (!data) return <Spinner />;

  async function change(enabled: boolean) {
    setBusy(true);
    setFailed('');
    try {
      await api.put('/admin/venue', { enabled });
      await reload();
    } catch (e) {
      setFailed(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const on = data.enabled;
  return (
    <>
      <PageHead title="3D Design" />
      <p className="mb-5 max-w-3xl text-sm text-soft">Choose whether visitors see the 3D venue at the top of the homepage. Your change goes live straight away; pages already open follow within a minute.</p>
      {failed && <div className="mb-4 max-w-3xl"><Alert>{failed}</Alert></div>}
      <section className="glass max-w-3xl overflow-hidden">
        <div className="relative">
          <img src="/venue/skyline.webp" alt="The 3D venue as visitors see it when the homepage opens" width={1600} height={900} className={`aspect-[21/9] w-full object-cover transition ${on ? '' : 'opacity-40 grayscale'}`} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div className="min-w-0" role="status">
            <p className="font-semibold">{on ? 'The 3D design is active' : 'The 3D design is closed'}</p>
            <p className="mt-1 text-sm text-soft">{on ? 'Visitors see the 3D venue on the website.' : 'Visitors see the standard homepage opening. No 3D is loaded.'}</p>
            {data.changedAt && <p className="mt-1 text-xs text-soft">Last changed {new Date(data.changedAt).toLocaleString()}{data.changedBy && ` by ${data.changedBy}`}</p>}
          </div>
          <button type="button" role="switch" aria-checked={on} aria-label="3D design on the website" disabled={busy} onClick={() => change(!on)}
            className="flex min-h-[44px] shrink-0 items-center gap-3 text-sm font-semibold disabled:opacity-60">
            <span>{busy ? 'Saving…' : on ? 'Active' : 'Closed'}</span>
            <span aria-hidden className={`relative h-8 w-14 rounded-full transition-colors ${on ? 'bg-electric' : 'bg-soft/50'}`}><span className={`absolute left-1 top-1 h-6 w-6 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-6' : ''}`} /></span>
          </button>
        </div>
      </section>
      <a href={`${BASE}/`} target="_blank" rel="noreferrer" className="btn-ghost mt-5">Open the website</a>
    </>
  );
}
