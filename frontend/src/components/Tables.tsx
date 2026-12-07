import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { errorMessage, get, savedBookings } from '../services/api';
import { Alert, Async, Avatar, Reveal } from './ui';

interface TableCard { _id: string; name: string; designation: string; organization: string; description: string; image: string; open: boolean }

const headers = ([id, token]: [string, string]) => ({ headers: { 'X-Registration-Id': id, 'X-Access-Token': token } });

/** Table cards for logged-in participants. Everyone else is asked to log in. */
export default function Tables() {
  const [session, setSession] = useState<[string, string] | null>(null);
  const [tables, setTables] = useState<TableCard[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [joinError, setJoinError] = useState('');
  const [joining, setJoining] = useState('');
  const [mustAccept, setMustAccept] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    // This browser may remember several bookings; use the first that still works.
    for (const entry of Object.entries(savedBookings())) {
      try {
        setTables(await get<TableCard[]>('/tables', headers(entry)));
        setSession(entry);
        break;
      } catch (e: any) {
        if (e?.response?.data?.error?.code === 'CONSENT_REQUIRED') {
          setMustAccept(entry[0]);
          break;
        }
        if (![401, 403].includes(e?.response?.status)) {
          setError(errorMessage(e));
          break;
        }
      }
    }
    setLoading(false);
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  async function join(table: TableCard) {
    setJoinError('');
    setJoining(table._id);
    // Opened during the click so that pop-up blockers allow it.
    const tab = window.open('', '_blank');
    try {
      const { meetingUrl } = await get<{ meetingUrl: string }>(`/tables/${table._id}/join`, headers(session!));
      if (tab) {
        tab.opener = null;
        tab.location.href = meetingUrl;
      } else window.location.assign(meetingUrl);
    } catch (e) {
      tab?.close();
      setJoinError(errorMessage(e));
    } finally {
      setJoining('');
    }
  }

  if (mustAccept) {
    return (
      <div className="glass px-6 py-10 text-center">
        <p className="text-soft">Our policies have been updated. Please accept them to see the tables.</p>
        <Link to={`/booking/${mustAccept}`} className="btn-primary mt-5">Review and accept</Link>
      </div>
    );
  }

  if (!loading && !error && !session) {
    return (
      <div className="glass px-6 py-10 text-center">
        <p className="text-soft">Log in to see the tables and join a conversation.</p>
        <div className="mt-5 flex flex-col justify-center gap-3 sm:flex-row">
          <Link to="/login?next=rooms" className="btn-primary">Log in</Link>
          <Link to="/register" className="btn-ghost">Register</Link>
        </div>
      </div>
    );
  }

  return (
    <Async loading={loading} error={error} retry={load} empty={!tables?.length} emptyText="Tables will be announced soon.">
      {joinError && <div className="mb-4"><Alert tone="info">{joinError}</Alert></div>}
      <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {tables?.map((t) => (
          <li key={t._id}>
            <Reveal className="glass card-hover flex h-full flex-col items-center p-6 text-center">
              <Avatar name={t.name} image={t.image} className="mb-4 h-24 w-24 rounded-full" />
              <h3 className="text-lg font-semibold">{t.name}</h3>
              <p className="text-sm font-semibold text-neon">{t.designation}</p>
              {t.organization && <p className="text-sm text-soft">{t.organization}</p>}
              {t.description && <p className="mt-3 text-sm text-soft">{t.description}</p>}
              <div className="mt-auto w-full pt-5">
                <button className="btn-primary w-full" disabled={!t.open || joining === t._id} onClick={() => join(t)}>
                  {!t.open ? 'Link coming soon' : joining === t._id ? 'Opening…' : 'Join table'}
                </button>
              </div>
            </Reveal>
          </li>
        ))}
      </ul>
    </Async>
  );
}
