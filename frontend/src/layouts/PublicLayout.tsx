import { motion } from 'framer-motion';
import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AdSlot } from '../components/ads/AdView';
import { AdsProvider } from '../components/ads/AdsProvider';
import EventSessionKeeper from '../components/EventSessionKeeper';
import AccountMenu from '../components/invite/AccountMenu';
import InviteButton from '../components/invite/InviteButton';
import ReplyPopup from '../components/ReplyPopup';
import InviteModal from '../components/invite/InviteModal';
import { ArrowOut } from '../components/ui';
import { useEvent } from '../context/EventContext';
import { useParticipant } from '../context/ParticipantContext';
import { EventPart, PreviewBar, Site, SiteMeta, useSite } from '../context/SiteContext';
import { dropEventPass, eventPass, onEventPass } from '../services/api';

const LINKS = [
  ['Home', 'home'], ['About', 'about'], ['Guests', 'speakers'], ['Agenda', 'agenda'],
  ['Virtual Rooms', 'rooms'], ['FAQs', 'faqs'], ['Contact', 'contact'],
];

/** The links for what is being shown (see Event Mode in the admin). The summit's are the full list above. */
function linksFor(site: Site) {
  const keep = (ids: string[]) => LINKS.filter(([, id]) => ids.includes(id));
  if (site.mode === 'summit') {
    const v = site.visibility;
    if (!v) return LINKS;
    if (!v.homepage) return keep(['home', 'about', 'contact']);
    const part: Record<string, EventPart> = { speakers: 'speakers', agenda: 'agenda', rooms: 'networking' };
    return LINKS.filter(([, id]) => !part[id] || (v.nav && v[part[id]]));
  }
  const v = site.event?.visibility;
  if (site.mode !== 'event' || !v?.homepage) return keep(['home', 'about', 'contact']);
  // A temporary event's page has its own sections; "About" is about the event.
  return [['Home', 'home'], ['About', 'event'], ...(v.nav && v.speakers ? [['Speakers', 'speakers'], ...(site.event?.speakers.some((s) => s.kind === 'guest') ? [['Guests', 'guests']] : [])] : []), ...(v.nav && v.agenda ? [['Agenda', 'agenda']] : []), ...(v.nav && site.event?.showcase ? [['AI Startups', 'startups']] : []), ['Contact', 'contact']];
}

// The full artwork is unreadable at header height, so the header pairs the emblem with live text.
const Logo = () => (
  <Link to="/#home" className="flex shrink-0 items-center gap-3" aria-label="Beyond Virtual AI Summit home">
    <img src="/logo-mark.webp" alt="" width={320} height={206} {...{ fetchpriority: 'high' }} decoding="async" className="h-8 w-auto sm:h-9" />
    <span className="leading-tight">
      <span className="block text-[17px] font-bold tracking-[0.06em] text-ice">BEYOND</span>
      <span className="block whitespace-nowrap text-[9px] tracking-[0.16em] text-soft max-[430px]:hidden">VIRTUAL AI SUMMIT</span>
    </span>
  </Link>
);

/** A temporary event goes under its organiser's name, without the BEYOND artwork. */
// ABTalks events carry its logo (taken from abtalks.in, in this site's colours); any other organiser is named in words.
const isAbTalks = (name: string) => /abtalks/i.test(name);
const AbTalksLogo = ({ name, className }: { name: string; className: string }) => <img src="/abtalks-logo.png" alt={name} width={543} height={112} decoding="async" className={`w-auto ${className}`} />;
const NameOnly = ({ name }: { name: string }) => (
  <Link to="/#home" className="flex min-h-[44px] min-w-0 shrink-0 items-center truncate text-lg font-bold text-ice">
    {isAbTalks(name) ? <AbTalksLogo name={name} className="h-7 sm:h-8" /> : name}
  </Link>
);

/** Which part of the page is being read, so the menu can mark it: the last listed section whose top has passed under the header. */
function useCurrentSection(ids: string, on: boolean) {
  const [current, setCurrent] = useState('');
  useEffect(() => {
    if (!on) return;
    const look = () => {
      const found = ids.split(' ').map((id) => document.getElementById(id)).filter((el): el is HTMLElement => !!el);
      const atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      const passed = found.filter((el) => el.getBoundingClientRect().top <= 160);
      setCurrent((atEnd && window.scrollY ? found[found.length - 1] : passed[passed.length - 1] ?? found[0])?.id ?? '');
    };
    look();
    // The sections arrive with the event, after the header.
    const watch = new ResizeObserver(look);
    watch.observe(document.body);
    window.addEventListener('scroll', look, { passive: true });
    return () => { watch.disconnect(); window.removeEventListener('scroll', look); };
  }, [ids, on]);
  return on ? current : '';
}

const POLICIES = [['/terms', 'Terms & Conditions'], ['/privacy', 'Privacy Policy'], ['/refund-policy', 'Cancellation & Refunds'], ['/disclaimer', 'Disclaimer']];

function FooterList({ title, links }: { title: string; links: string[][] }) {
  return (
    <nav aria-label={title}>
      <p className="mb-1 font-medium text-ice">{title}</p>
      <ul>{links.map(([to, name]) => <li key={name}><Link to={to} className="inline-flex min-h-[32px] items-center transition hover:text-neon lg:min-h-[24px]">{name}</Link></li>)}</ul>
    </nav>
  );
}

export default function PublicLayout() {
  const [open, setOpen] = useState(false);
  const { pathname, hash, state } = useLocation();
  const { event, error } = useEvent();
  const { participant, logout } = useParticipant();
  const [invite, setInvite] = useState(false);
  const navigate = useNavigate();
  const approved = participant.status === 'approved';
  const { site, pending } = useSite();
  const links = pending ? [] : linksFor(site);
  const summit = site.mode === 'summit' && !pending;
  // Somebody registered for the temporary event on screen is signed in to it on this browser.
  const slug = !pending && site.mode === 'event' ? site.event?.slug ?? '' : '';
  const code = useSyncExternalStore(onEventPass, () => (slug ? eventPass(slug)?.code ?? '' : ''));
  const mine = code ? `/events/${slug}/pass/${code}` : '';
  const leaveEvent = () => { setOpen(false); dropEventPass(slug); logout(); navigate('/'); };
  // Where Register leads: the summit's form, the temporary event's, or nowhere.
  const register = pending || mine ? '' : summit ? (site.visibility?.registration === false ? '' : '/register')
    : site.event?.registration?.state !== 'open' ? '' : site.event.visibility.homepage ? '/#register' : `/events/${site.event.slug}#register`;
  const has = (id: string) => links.some((l) => l[1] === id);
  const plain = !pending && site.mode === 'event'; // light colours and no BEYOND logo
  const name = site.event?.organizer || site.event?.name || 'Event';
  const spy = plain && pathname === '/';
  const section = useCurrentSection(links.map((l) => l[1]).join(' '), spy);
  const marked = (id: string) => (pathname === '/' && (spy && section ? section === id : hash === `#${id}`) ? ('location' as const) : undefined);

  useLayoutEffect(() => {
    if (pending) return;
    const root = document.documentElement;
    try { if (plain) localStorage.setItem('site-light', '1'); else localStorage.removeItem('site-light'); } catch { /* storage blocked */ }
    if (!plain) {
      if (root.dataset.theme === 'light') delete root.dataset.theme;
      return;
    }
    const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    root.dataset.theme = 'light';
    if (icon) icon.href = 'data:,';
    return () => { delete root.dataset.theme; if (icon) icon.href = '/favicon.png'; };
  }, [plain, pending]);

  // Escape closes the mobile menu.
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [open]);

  useEffect(() => {
    setOpen(false);
    if (state?.keepScroll) return; // a pop-up was closed: stay where the reader was
    if (!hash || hash.startsWith('#token=')) {
      window.scrollTo(0, 0);
      return;
    }
    // Wait a tick so the target page has rendered.
    const t = setTimeout(() => document.getElementById(hash.slice(1))?.scrollIntoView(), 60);
    return () => clearTimeout(t);
  }, [pathname, hash]);

  // Until the server says which event is live, nothing is drawn: a header drawn now would be the summit's.
  if (pending) return <div className="min-h-screen" aria-busy="true" />;

  return (
    <AdsProvider>
    <EventSessionKeeper />
    <SiteMeta />
    <div className="flex min-h-screen flex-col">
      <header className="site-header" data-open={open || undefined}>
        <div className="container-x flex h-full items-center justify-between gap-4">
          {plain ? <NameOnly name={name} /> : <Logo />}
          <nav aria-label="Main" className="site-nav hidden items-center gap-5 text-sm text-ice lg:flex xl:gap-8">
            {links.map(([name, id]) => (
              <Link key={id} to={`/#${id}`} aria-current={marked(id)}>{name}</Link>
            ))}
          </nav>
          <div className="flex items-center gap-2 sm:gap-5">
            {mine ? (
              <>
                <button type="button" className="hidden min-h-[44px] items-center text-sm transition hover:text-neon sm:inline-flex" onClick={leaveEvent}>Log out</button>
                <Link to={mine} className="btn-white !min-h-[44px] whitespace-nowrap !px-4 sm:!px-5">My registration</Link>
              </>
            ) : approved ? (
              <>
                {summit && register && <InviteButton onClick={() => setInvite(true)} />}
                <AccountMenu />
              </>
            ) : participant.status === 'checking' ? (
              <span aria-hidden className="hidden h-10 w-40 animate-pulse rounded-full bg-ice/[0.04] sm:block" />
            ) : (
              <>
                <Link to="/login" className="hidden min-h-[44px] items-center text-sm transition hover:text-neon sm:inline-flex">Log in</Link>
                {register && <Link to={register} className="btn-white !min-h-[44px] whitespace-nowrap !px-4 max-sm:!gap-2 max-[359px]:!px-3 max-[359px]:[&>svg]:hidden sm:!px-5">Register<ArrowOut /></Link>}
              </>
            )}
            <button className="site-burger -mr-2.5 lg:hidden" aria-label="Menu" aria-expanded={open} onClick={() => setOpen(!open)}><span /><span /></button>
          </div>
        </div>
        {open && (
          <nav aria-label="Mobile" className="absolute inset-x-0 top-full max-h-[calc(100dvh-var(--header))] overflow-y-auto border-b border-line bg-navy lg:hidden">
            <div className="container-x flex flex-col py-4">
              {links.map(([name, id]) => (
                <Link key={id} to={`/#${id}`} aria-current={marked(id)} onClick={() => setOpen(false)} className="border-b border-line/50 py-3.5 text-xl tracking-[-0.02em] text-ice hover:text-neon">{name}</Link>
              ))}
              {mine ? (
                <div className="grid grid-cols-2 gap-3 py-5">
                  <Link to={mine} onClick={() => setOpen(false)} className="btn-white">My registration</Link>
                  <button type="button" className="btn-ghost" onClick={leaveEvent}>Log out</button>
                </div>
              ) : approved ? (
                <div className="grid gap-3 py-5">
                  {summit && register && <InviteButton className="w-full" onClick={() => { setOpen(false); setInvite(true); }} />}
                  <div className="grid grid-cols-2 gap-3">
                    <Link to={`/booking/${participant.id}`} onClick={() => setOpen(false)} className="btn-ghost">My booking</Link>
                    <button type="button" className="btn-ghost" onClick={() => { setOpen(false); logout(); navigate('/'); }}>Log out</button>
                  </div>
                </div>
              ) : participant.status === 'checking' ? null : (
                <div className="grid grid-cols-2 gap-3 py-5">
                  <Link to="/login" onClick={() => setOpen(false)} className="btn-ghost">Log in</Link>
                  {register && <Link to={register} onClick={() => setOpen(false)} className="btn-white">Register</Link>}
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

      <ReplyPopup />

      <footer className="pb-4 text-xs text-soft">
        <AdSlot placement="footer" className="container-x border-t border-[#b8d6ff30] py-4" />
        <div className="container-x grid grid-cols-2 gap-x-6 gap-y-4 border-t border-[#b8d6ff30] pt-5 md:grid-cols-[1.7fr_1fr_1fr_1fr_1.2fr]">
          <div className="col-span-2 md:col-span-1">
            {plain ? (isAbTalks(name) ? <AbTalksLogo name={name} className="h-8" /> : <p className="text-sm font-bold text-ice">{site.event?.name}</p>) : (
              <Link to="/#home" className="inline-block">
                <img src="/logo-footer.webp" alt="Beyond Virtual AI Summit" width={300} height={198} loading="lazy" decoding="async" className="h-12 w-auto" />
              </Link>
            )}
            <p className="mt-1 max-w-[16rem]">Organized by {plain ? name : event?.organizers ?? 'ABTalksOnAI × ABTech'}</p>
          </div>
          <FooterList title={summit ? 'Summit' : 'Explore'} links={plain ? links.filter(([, id]) => id !== 'home' && id !== 'contact').map(([text, id]) => [`/#${id}`, text]) : [['/#about', 'About'], ...(has('speakers') ? [['/#speakers', 'Guests']] : []), ...(has('agenda') ? [['/#agenda', 'Agenda']] : [])]} />
          <FooterList title="Attend" links={mine ? [[mine, 'My registration']] : approved ? [[`/booking/${participant.id}`, 'My booking'], ...(has('rooms') ? [['/#rooms', 'Virtual rooms']] : [])] : [...(register ? [[register, 'Register']] : []), ...(has('rooms') ? [['/#rooms', 'Virtual rooms']] : []), ['/login', 'Log in']]} />
          <FooterList title="Help" links={[...(has('faqs') ? [['/#faqs', 'FAQs']] : []), ['/#contact', 'Contact']]} />
          <FooterList title="Policies" links={POLICIES} />
        </div>
      </footer>
      <PreviewBar />
    </div>
    </AdsProvider>
  );
}
