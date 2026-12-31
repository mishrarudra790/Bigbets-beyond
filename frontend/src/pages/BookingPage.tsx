import { PassBand, Tier } from '../components/passes';
import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { AdSlot } from '../components/ads/AdView';
import AccessLinkForm from '../components/AccessLinkForm';
import EntryPass from '../components/ticket/EntryPass';

import Confirmation from '../components/Confirmation';
import BookingSuccess from '../components/ticket/BookingSuccess';
import ConsentManager from '../components/ConsentManager';
import PassBadge from '../components/PassBadge';
import EventTicket from '../components/ticket/EventTicket';
import { useSite } from '../context/SiteContext';
import { Alert, ArrowOut, Fancy, Spinner } from '../components/ui';
import { payNow, rupees } from '../services/payments';
import { useFetch } from '../hooks/useFetch';
import { errorMessage, forgetBooking, get, saveBooking, savedBookings, tokenHeader } from '../services/api';
import type { Booking } from '../types';
import { timeRange, useZone } from '../utils/format';

interface Join { room: string; meetingUrl: string; qaInfo: string; schedule: { _id: string; title: string; startTime: string; endTime: string }[] }

// Pulls in the phone-number library, so it loads only when the booking page is opened.
const ProfileCard = lazy(() => import('../components/registration/ProfileCard'));

/** While another event is on the website, a booking shows that event's ticket, not the summit's. The booking itself is left as it is. */
export default function BookingPage() {
  const { site, pending } = useSite();
  if (pending) return <Spinner />;
  return site.mode === 'event' && site.event ? <EventTicket slug={site.event.slug} name={site.event.name} /> : <SummitBooking />;
}

function SummitBooking() {
  useZone();
  const { id = '' } = useParams();
  const { hash, pathname } = useLocation();
  const navigate = useNavigate();
  const fromLink = hash.startsWith('#token=') ? hash.slice(7) : '';
  const [token, setToken] = useState(() => fromLink || savedBookings()[id] || '');
  const [booking, setBooking] = useState<Booking | null>(null);
  const [error, setError] = useState('');
  const [join, setJoin] = useState<Join | null>(null);
  const [joinError, setJoinError] = useState('');
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState('');
  const sales = useFetch<{ paymentsOpen: boolean }>('/passes');
  const [returned] = useState(() => new URLSearchParams(window.location.search).get('payment'));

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

  async function pay() {
    setPaying(true);
    setPayError('');
    try {
      await payNow(id, token, booking?.payment?.amount);
    } catch (e) {
      setPayError(errorMessage(e));
      setPaying(false);
    }
  }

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

  if (!token || error) {
    return (
      <div className="container-x badge-side py-8 lg:py-0">
        <PassBadge />
        <div className="w-full max-w-xl space-y-5 lg:py-14">
          <p className="eyebrow">Your account</p>
          <h1 className="h-section"><Fancy text="My booking" /></h1>
          <Alert>{error || 'Please log in to see your booking.'}</Alert>
          <Link className="btn-white w-full" to="/login">Log in<ArrowOut /></Link>
          <AccessLinkForm />
        </div>
      </div>
    );
  }

  return (
    <div className={`container-x py-12 sm:py-16 ${ticket ? 'max-w-5xl' : 'max-w-2xl'}`}>
      <p className="eyebrow">My booking</p>
      <div className={ticket ? '' : 'glass p-5 sm:p-8'}>
        {!booking ? (
          <Spinner />
        ) : (
          <div className="space-y-6">
            {returned === 'success' && !booking.confirmed && <Alert tone="info">Thank you. Your payment is being confirmed; press Refresh status in a moment.</Alert>}
            {returned === 'failed' && booking.payment?.status !== 'paid' && <Alert>The payment was not completed. You have not been charged for this attempt; you can try again below.</Alert>}
            {booking.payment && booking.payment.status !== 'paid' && booking.registrationStatus === 'pending' && (sales.data && !sales.data.paymentsOpen ? (
              <Alert tone="info">Paid entry is closed at the moment, so this booking cannot be paid for. Please contact the organisers if you need help.</Alert>
            ) : (
              <div className="rounded-xl border border-neon/40 bg-neon/5 p-4">
                <p className="font-semibold">Complete your payment to confirm your seat</p>
                <p className="mt-1 text-sm text-soft">Amount due: {rupees(booking.payment.amount)}. You will pay on PayU's secure page by UPI, QR code, credit/debit card or net banking.</p>
                {payError && <div className="mt-3"><Alert>{payError}</Alert></div>}
                <button className="btn-primary mt-4 w-full sm:w-auto" disabled={paying} onClick={pay}>{paying ? 'Opening PayU…' : `Pay ${rupees(booking.payment.amount)}`}</button>
              </div>
            ))}
            {booking.passTier && <div className={ticket ? 'mx-auto max-w-2xl' : ''}><PassBand tier={booking.passTier as Tier} name={booking.ticket} /></div>}
            {ticket ? <BookingSuccess booking={booking} token={token} canJoin={canJoin} joined={Boolean(join)} onJoin={joinRoom} /> : <Confirmation booking={booking} />}
            <AdSlot placement="booking" className={ticket ? 'mx-auto max-w-2xl' : ''} />
            <div className={ticket ? 'glass mx-auto max-w-2xl space-y-6 p-5 sm:p-8' : 'contents'}>
            {booking.ticketPass && <EntryPass booking={booking} token={token} onResend={load} />}
            {booking.registrationStatus !== 'rejected' && booking.registrationStatus !== 'cancelled' && <Suspense fallback={null}><ProfileCard booking={booking} token={token} onSaved={load} /></Suspense>}
            <ConsentManager key={String(booking.consent.needsAcceptance)} booking={booking} token={token} onSaved={load} />
            {canJoin && (
              <div className="space-y-3 border-t border-line/60 pt-5">
                {!ticket && <Link className="btn-ghost w-full" to="/#rooms">Visit virtual rooms</Link>}
                {!ticket && !join && <button className="btn-primary w-full" onClick={joinRoom}>Join room</button>}
                {joinError && <Alert tone="info">{joinError}</Alert>}
                {join && (
                  <div className="space-y-3">
                    <h3 className="text-lg font-semibold">{join.room}</h3>
                    {join.qaInfo && <p className="text-sm text-soft">{join.qaInfo}</p>}
                    <ul className="text-sm text-soft">{join.schedule.map((s) => <li key={s._id}>{timeRange(s.startTime, s.endTime)} · {s.title}</li>)}</ul>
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
