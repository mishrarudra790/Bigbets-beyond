import { useEffect, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { useEvent } from '../context/EventContext';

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
      <header className="sticky top-0 z-40 border-b border-white/10 bg-navy/85 backdrop-blur-md">
        <div className="container-x flex h-16 items-center justify-between gap-4">
          <Logo />
          <nav aria-label="Main" className="hidden items-center gap-5 text-sm text-soft lg:flex xl:gap-7">
            {LINKS.map(([name, id]) => (
              <Link key={id} to={`/#${id}`} className="hover:text-gold">{name}</Link>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            <Link to="/login" className="px-2 text-sm text-soft hover:text-gold">Log in</Link>
            <Link to="/register" className="btn-gold !min-h-[40px] !px-4">Book Your Seat</Link>
            <button className="h-11 w-11 rounded-lg border border-white/15 lg:hidden" aria-label="Menu" aria-expanded={open} onClick={() => setOpen(!open)}>
              {open ? '✕' : '☰'}
            </button>
          </div>
        </div>
        {open && (
          <nav aria-label="Mobile" className="border-t border-white/10 bg-navy lg:hidden">
            <div className="container-x flex flex-col py-2">
              {LINKS.map(([name, id]) => (
                <Link key={id} to={`/#${id}`} onClick={() => setOpen(false)} className="py-3 text-soft hover:text-gold">{name}</Link>
              ))}
              <Link to="/register" className="btn-gold my-3">Register Now</Link>
            </div>
          </nav>
        )}
      </header>

      {error && <div className="bg-red-500/15 px-4 py-2 text-center text-sm text-red-200">{error}</div>}

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t border-white/10 py-10 text-sm text-white/55">
        <div className="container-x flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <Link to="/#home" className="self-start sm:self-auto">
            <img src="/logo.png" alt="Beyond Virtual AI Summit" width={900} height={595} className="h-32 w-auto" />
          </Link>
          <p>Organized by {event?.organizers ?? 'ABTalksOnAI × ABTech'}</p>
          <Link to="/admin/login" className="hover:text-gold">Organizer sign in</Link>
        </div>
      </footer>
    </div>
  );
}
