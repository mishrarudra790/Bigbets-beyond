import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import AccessLinkForm from '../components/AccessLinkForm';
import Confirmation from '../components/Confirmation';
import BookingSuccess from '../components/ticket/BookingSuccess';
import ConsentManager from '../components/ConsentManager';
import { Alert, Spinner } from '../components/ui';
import { errorMessage, forgetBooking, get, saveBooking, savedBookings, tokenHeader } from '../services/api';
import type { Booking } from '../types';
import { time } from '../utils/format';

interface Join { room: string; meetingUrl: string; qaInfo: string; schedule: { _id: string; title: string; startTime: string; endTime: string }[] }

export default function BookingPage() {
  const { id = '' } = useParams();
  const { hash, pathname } = useLocation();
  const navigate = useNavigate();
  const fromLink = hash.startsWith('#token=') ? hash.slice(7) : '';
  const [token, setToken] = useState(() => fromLink || savedBookings()[id] || '');
  const [booking, setBooking] = useState<Booking | null>(null);
  const [error, setError] = useState('');
  const [join, setJoin] = useState<Join | null>(null);
  const [joinError, setJoinError] = useState('');

  // Keep the key out of the address bar and history once it has been read.
  useEffect(() => {
    if (!fromLink) return;
    setToken(fromLink);
    saveBooking(id, fromLink);
    navigate(pathname, { replace: true });
  }, [fromLink, id, navigate, pathname]);

  const load = useCallback(() => {
    if (!token) return;
    get<Booking>(`/registrations/${id}`, tokenHeader(token)).then(
      (b) => { setBooking(b); setError(''); },
      (e) => setError(errorMessage(e)),
    );
  }, [id, token]);
  useEffect(load, [load]);

  async function joinRoom() {
    setJoinError('');
    try {
      setJoin(await get<Join>(`/registrations/${id}/join`, tokenHeader(token)));
    } catch (e) {
      setJoinError(errorMessage(e));
    }
  }

  // The ticket is for confirmed (approved) bookings only. Pending, rejected and cancelled ones keep the status card.
  const ticket = Boolean(booking?.confirmed && booking.registrationStatus === 'approved');
  const canJoin = Boolean(booking?.confirmed && !booking.consent.needsAcceptance);

  return (
    <div className={`container-x py-12 ${ticket ? 'max-w-5xl' : 'max-w-2xl'}`}>
      <p className="eyebrow">My booking</p>
      <div className={ticket ? '' : 'glass p-5 sm:p-8'}>
        {!token || error ? (
          <div className="space-y-4">
            <Alert>{error || 'Please log in to see your booking.'}</Alert>
            <Link className="btn-primary w-full" to="/login">Log in</Link>
            <AccessLinkForm />
          </div>
        ) : !booking ? (
          <Spinner />
        ) : (
          <div className="space-y-6">
            {ticket ? <BookingSuccess booking={booking} canJoin={canJoin} joined={Boolean(join)} onJoin={joinRoom} /> : <Confirmation booking={booking} />}
            <div className={ticket ? 'glass mx-auto max-w-2xl space-y-6 p-5 sm:p-8' : 'contents'}>
            <ConsentManager key={String(booking.consent.needsAcceptance)} booking={booking} token={token} onSaved={load} />
            {canJoin && (
              <div className="space-y-3 border-t border-white/10 pt-5">
                {!ticket && <Link className="btn-ghost w-full" to="/#rooms">Visit virtual rooms</Link>}
                {!ticket && !join && <button className="btn-primary w-full" onClick={joinRoom}>Join room</button>}
                {joinError && <Alert tone="info">{joinError}</Alert>}
                {join && (
                  <div className="space-y-3">
                    <h3 className="text-lg font-semibold">{join.room}</h3>
                    {join.qaInfo && <p className="text-sm text-soft">{join.qaInfo}</p>}
                    <ul className="text-sm text-soft">{join.schedule.map((s) => <li key={s._id}>{time(s.startTime)}–{time(s.endTime)} IST · {s.title}</li>)}</ul>
                    <a className="btn-primary w-full" href={join.meetingUrl} target="_blank" rel="noopener noreferrer">Enter the meeting ↗</a>
                  </div>
                )}
              </div>
            )}
            <div className="flex gap-2">
              <button className="btn-sm" onClick={load}>Refresh status</button>
              <button className="btn-sm" onClick={() => { forgetBooking(id); navigate('/login'); }}>Log out</button>
            </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
