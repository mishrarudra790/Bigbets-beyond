import { motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import AccountMenu from '../components/invite/AccountMenu';
import InviteButton from '../components/invite/InviteButton';
import InviteModal from '../components/invite/InviteModal';
import { useEvent } from '../context/EventContext';
import { useParticipant } from '../context/ParticipantContext';

const LINKS = [
  ['Home', 'home'], ['About', 'about'], ['Speakers', 'speakers'], ['Agenda', 'agenda'],
  ['Virtual Rooms', 'rooms'], ['FAQs', 'faqs'], ['Contact', 'contact'],
];

// The full artwork is unreadable at header height, so the header pairs the emblem with live text.
const Logo = () => (
  <Link to="/#home" className="flex shrink-0 items-center gap-2.5" aria-label="Beyond Virtual AI Summit home">
    <img src="/logo-mark.png" alt="" width={320} height={206} className="h-10 w-auto" />
    <span className="font-display leading-tight">
      <span className="block text-base font-bold tracking-[0.12em] text-white">BEYOND</span>
      <span className="block whitespace-nowrap text-[9px] tracking-[0.18em] text-white/80">VIRTUAL AI SUMMIT</span>
    </span>
  </Link>
);

export default function PublicLayout() {
  const [open, setOpen] = useState(false);
  const { pathname, hash } = useLocation();
  const { event, error } = useEvent();
  const { participant, logout } = useParticipant();
  const [invite, setInvite] = useState(false);
  const navigate = useNavigate();
  const approved = participant.status === 'approved';

  useEffect(() => {
    setOpen(false);
    if (!hash || hash.startsWith('#token=')) {
      window.scrollTo(0, 0);
      return;
    }
    // Wait a tick so the target page has rendered.
    const t = setTimeout(() => document.getElementById(hash.slice(1))?.scrollIntoView(), 60);
    return () => clearTimeout(t);
  }, [pathname, hash]);

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 border-b border-purple2/25 bg-navy/75 backdrop-blur-xl">
        <div className="container-x flex h-16 items-center justify-between gap-3">
          <Logo />
          <nav aria-label="Main" className="hidden items-center gap-4 text-sm text-soft lg:flex xl:gap-7">
            {LINKS.map(([name, id]) => (
              <Link key={id} to={`/#${id}`} className="relative whitespace-nowrap py-2 transition after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:origin-left after:scale-x-0 after:bg-spectrum after:transition-transform hover:text-ice hover:after:scale-x-100">{name}</Link>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            {approved ? (
              <>
                <InviteButton onClick={() => setInvite(true)} />
                <AccountMenu />
              </>
            ) : participant.status === 'checking' ? (
              <span aria-hidden className="hidden h-10 w-40 animate-pulse rounded-xl bg-white/5 sm:block" />
            ) : (
              <>
                <Link to="/login" className="btn-ghost hidden !min-h-[40px] !px-4 sm:inline-flex">Login</Link>
                <Link to="/register" className="btn-primary hidden !min-h-[40px] whitespace-nowrap !px-4 min-[420px]:inline-flex">Book Your Seat</Link>
              </>
            )}
            <button className="h-11 w-11 shrink-0 rounded-xl border border-soft/25 lg:hidden" aria-label="Menu" aria-expanded={open} onClick={() => setOpen(!open)}>
              {open ? '✕' : '☰'}
            </button>
          </div>
        </div>
        {open && (
          <nav aria-label="Mobile" className="max-h-[calc(100dvh-4rem)] overflow-y-auto border-t border-white/10 bg-navy lg:hidden">
            <div className="container-x flex flex-col py-2">
              {LINKS.map(([name, id]) => (
                <Link key={id} to={`/#${id}`} onClick={() => setOpen(false)} className="py-3 text-soft hover:text-neon">{name}</Link>
              ))}
              {approved ? (
                <div className="grid gap-3 py-3">
                  <InviteButton className="w-full" onClick={() => { setOpen(false); setInvite(true); }} />
                  <div className="grid grid-cols-2 gap-3">
                    <Link to={`/booking/${participant.id}`} onClick={() => setOpen(false)} className="btn-ghost">My booking</Link>
                    <button type="button" className="btn-ghost" onClick={() => { setOpen(false); logout(); navigate('/'); }}>Log out</button>
                  </div>
                </div>
              ) : participant.status === 'checking' ? null : (
                <div className="grid grid-cols-2 gap-3 py-3">
                  <Link to="/login" className="btn-ghost">Login</Link>
                  <Link to="/register" className="btn-primary">Book Your Seat</Link>
                </div>
              )}
            </div>
          </nav>
        )}
      </header>

      {error && <div className="bg-red-500/15 px-4 py-2 text-center text-sm text-red-200">{error}</div>}

      <main className="flex-1">
        <motion.div key={pathname} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3 }}>
          <Outlet />
        </motion.div>
      </main>

      <InviteModal open={invite && approved} onClose={() => setInvite(false)} />

      <footer className="border-t border-purple2/25 bg-slate2/40 py-10 text-sm text-soft">
        <div className="container-x flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <Link to="/#home" className="self-start sm:self-auto">
            <img src="/logo.png" alt="Beyond Virtual AI Summit" width={900} height={595} className="h-32 w-auto" />
          </Link>
          <p>Organized by {event?.organizers ?? 'ABTalksOnAI × ABTech'}</p>
          <Link to="/admin/login" className="hover:text-neon">Organizer sign in</Link>
        </div>
        <nav aria-label="Legal" className="container-x mt-6 flex flex-wrap gap-x-5 gap-y-2 border-t border-white/10 pt-5">
          {[['/terms', 'Terms & Conditions'], ['/privacy', 'Privacy Policy'], ['/refund-policy', 'Cancellation & Refunds'], ['/disclaimer', 'Disclaimer']].map(([to, name]) => (
            <Link key={to} to={to} className="py-1 hover:text-neon">{name}</Link>
          ))}
        </nav>
      </footer>
    </div>
  );
}
