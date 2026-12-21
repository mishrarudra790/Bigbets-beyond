import { motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AdSlot } from '../components/ads/AdView';
import { AdsProvider } from '../components/ads/AdsProvider';
import EventSessionKeeper from '../components/EventSessionKeeper';
import AccountMenu from '../components/invite/AccountMenu';
import InviteButton from '../components/invite/InviteButton';
import InviteModal from '../components/invite/InviteModal';
import { useEvent } from '../context/EventContext';
import { useParticipant } from '../context/ParticipantContext';

const LINKS = [
  ['Home', 'home'], ['About', 'about'], ['Guests', 'speakers'], ['Agenda', 'agenda'],
  ['Virtual Rooms', 'rooms'], ['FAQs', 'faqs'], ['Contact', 'contact'],
];

// The full artwork is unreadable at header height, so the header pairs the emblem with live text.
const Logo = () => (
  <Link to="/#home" className="flex shrink-0 items-center gap-2.5" aria-label="Beyond Virtual AI Summit home">
    <img src="/logo-nav.webp" alt="BEYOND Virtual AI Summit Logo" width={125} height={192} {...{ fetchpriority: 'high' }} decoding="async" className="h-11 w-auto sm:h-12" />
    <span className="font-display leading-tight">
      <span className="block text-base font-bold tracking-[0.12em] text-ice">BEYOND</span>
      <span className="block whitespace-nowrap text-[9px] tracking-[0.18em] text-soft max-[359px]:hidden">VIRTUAL AI SUMMIT</span>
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

  // Escape closes the mobile menu.
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [open]);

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
    <AdsProvider>
    <EventSessionKeeper />
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 border-b border-line bg-navy/95 backdrop-blur-xl">
        <div className="container-x flex h-16 items-center justify-between gap-3">
          <Logo />
          <nav aria-label="Main" className="hidden items-center gap-4 text-sm font-medium text-ice lg:flex xl:gap-7">
            {LINKS.map(([name, id]) => (
              <Link key={id} to={`/#${id}`} className="relative whitespace-nowrap py-2 transition after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:origin-left after:scale-x-0 after:bg-neon after:transition-transform hover:text-neon hover:after:scale-x-100">{name}</Link>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            {approved ? (
              <>
                <InviteButton onClick={() => setInvite(true)} />
                <AccountMenu />
              </>
            ) : participant.status === 'checking' ? (
              <span aria-hidden className="hidden h-10 w-40 animate-pulse rounded-xl bg-ice/[0.04] sm:block" />
            ) : (
              <>
                <Link to="/login" className="btn-ghost hidden !min-h-[40px] !px-4 sm:inline-flex">Login</Link>
                <Link to="/register" aria-label="Book Your Seat" className="btn-primary !min-h-[40px] whitespace-nowrap !px-3 text-xs sm:!px-4 sm:text-sm"><span className="min-[420px]:hidden">Book Seat</span><span className="hidden min-[420px]:inline">Book Your Seat</span></Link>
              </>
            )}
            <button className="h-11 w-11 shrink-0 rounded-xl border border-line text-ice lg:hidden" aria-label="Menu" aria-expanded={open} onClick={() => setOpen(!open)}>
              {open ? '✕' : '☰'}
            </button>
          </div>
        </div>
        {open && (
          <nav aria-label="Mobile" className="max-h-[calc(100dvh-4rem)] overflow-y-auto border-t border-line bg-navy lg:hidden">
            <div className="container-x flex flex-col py-2">
              {LINKS.map(([name, id]) => (
                <Link key={id} to={`/#${id}`} onClick={() => setOpen(false)} className="py-3 font-medium text-ice hover:text-neon">{name}</Link>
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
                  <Link to="/login" onClick={() => setOpen(false)} className="btn-ghost">Login</Link>
                  <Link to="/register" onClick={() => setOpen(false)} className="btn-primary">Book Your Seat</Link>
                </div>
              )}
            </div>
          </nav>
        )}
      </header>

      {error && <div className="bg-red-50 px-4 py-2 text-center text-sm text-red-700">{error}</div>}

      <main className="flex-1">
        <motion.div key={pathname} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3 }}>
          <Outlet />
        </motion.div>
      </main>

      <InviteModal open={invite && approved} onClose={() => setInvite(false)} />

      <footer className="border-t border-line bg-slate2 py-3 text-sm text-soft">
        <AdSlot placement="footer" className="container-x border-b border-line/60 pb-3" />
        <div className="container-x flex flex-col items-start gap-3 lg:flex-row lg:items-center lg:justify-between">
          <Link to="/#home" className="shrink-0 rounded-xl bg-ice px-3 py-1">
            <img src="/logo-footer.webp" alt="Beyond Virtual AI Summit" width={300} height={198} loading="lazy" decoding="async" className="h-12 w-auto" />
          </Link>
          <nav aria-label="Legal" className="flex flex-wrap gap-x-5 gap-y-1">
            {[['/terms', 'Terms & Conditions'], ['/privacy', 'Privacy Policy'], ['/refund-policy', 'Cancellation & Refunds'], ['/disclaimer', 'Disclaimer']].map(([to, name]) => (
              <Link key={to} to={to} className="inline-flex min-h-[44px] items-center hover:text-neon lg:min-h-0 lg:py-1">{name}</Link>
            ))}
          </nav>
          <p className="shrink-0">Organized by {event?.organizers ?? 'ABTalksOnAI × ABTech'}</p>
        </div>
      </footer>
    </div>
    </AdsProvider>
  );
}
