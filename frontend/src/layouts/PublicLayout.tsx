import { motion } from 'framer-motion';
import { useEffect, useLayoutEffect, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AdSlot } from '../components/ads/AdView';
import { AdsProvider } from '../components/ads/AdsProvider';
import EventSessionKeeper from '../components/EventSessionKeeper';
import AccountMenu from '../components/invite/AccountMenu';
import InviteButton from '../components/invite/InviteButton';
import InviteModal from '../components/invite/InviteModal';
import { ArrowOut } from '../components/ui';
import { useEvent } from '../context/EventContext';
import { useParticipant } from '../context/ParticipantContext';
import { EventPart, PreviewBar, Site, SiteMeta, useSite } from '../context/SiteContext';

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
  return [['Home', 'home'], ['About', 'event'], ...(v.nav && v.speakers ? [['Speakers', 'speakers'], ['Guests', 'guests']] : []), ...(v.nav && v.agenda ? [['Agenda', 'agenda']] : []), ['Contact', 'contact']];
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
const NameOnly = ({ name }: { name: string }) => <Link to="/#home" className="min-w-0 truncate text-lg font-bold text-ice">{name}</Link>;

const POLICIES = [['/terms', 'Terms & Conditions'], ['/privacy', 'Privacy Policy'], ['/refund-policy', 'Cancellation & Refunds'], ['/disclaimer', 'Disclaimer']];

function FooterList({ title, links }: { title: string; links: string[][] }) {
  return (
    <nav aria-label={title}>
      <p className="mb-2 text-sm font-medium text-ice">{title}</p>
      <ul>{links.map(([to, name]) => <li key={name}><Link to={to} className="inline-flex min-h-[40px] items-center transition hover:text-neon lg:min-h-[34px]">{name}</Link></li>)}</ul>
    </nav>
  );
}

export default function PublicLayout() {
  const [open, setOpen] = useState(false);
  const { pathname, hash } = useLocation();
  const { event, error } = useEvent();
  const { participant, logout } = useParticipant();
  const [invite, setInvite] = useState(false);
  const navigate = useNavigate();
  const approved = participant.status === 'approved';
  const { site, pending } = useSite();
  const links = pending ? [] : linksFor(site);
  const summit = site.mode === 'summit' && !pending;
  // Where Register leads: the summit's form, the temporary event's, or nowhere.
  const register = pending ? '' : summit ? (site.visibility?.registration === false ? '' : '/register')
    : site.event?.registration?.state !== 'open' ? '' : site.event.visibility.homepage ? '/#register' : `/events/${site.event.slug}#register`;
  const has = (id: string) => links.some((l) => l[1] === id);
  const plain = !pending && site.mode === 'event'; // light colours and no BEYOND logo
  const name = site.event?.organizer || site.event?.name || 'Event';

  useLayoutEffect(() => {
    if (pending) return;
    const root = document.documentElement;
    try { if (plain) localStorage.setItem('site-light', '1'); else localStorage.removeItem('site-light'); } catch { /* storage blocked */ }
    if (!plain) {
      if (root.dataset.theme === 'light') delete root.dataset.theme;
      return;
    }
    const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    const was = icon?.href ?? '';
    root.dataset.theme = 'light';
    if (icon) icon.href = 'data:,';
    return () => { delete root.dataset.theme; if (icon) icon.href = was; };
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
    <SiteMeta />
    <div className="flex min-h-screen flex-col">
      <header className="site-header" data-open={open || undefined}>
        <div className="container-x flex h-full items-center justify-between gap-4">
          {plain ? <NameOnly name={name} /> : <Logo />}
          <nav aria-label="Main" className="site-nav hidden items-center gap-5 text-sm text-ice lg:flex xl:gap-8">
            {links.map(([name, id]) => (
              <Link key={id} to={`/#${id}`} aria-current={pathname === '/' && hash === `#${id}` ? 'location' : undefined}>{name}</Link>
            ))}
          </nav>
          <div className="flex items-center gap-2 sm:gap-5">
            {approved ? (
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
                <Link key={id} to={`/#${id}`} onClick={() => setOpen(false)} className="border-b border-line/50 py-3.5 text-xl tracking-[-0.02em] text-ice hover:text-neon">{name}</Link>
              ))}
              {approved ? (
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

      <footer className="pb-10 text-sm text-soft">
        <AdSlot placement="footer" className="container-x border-t border-[#b8d6ff30] py-6" />
        <div className="container-x grid grid-cols-2 gap-x-6 gap-y-9 border-t border-[#b8d6ff30] pt-12 md:grid-cols-[1.7fr_1fr_1fr_1fr_1.2fr]">
          <div className="col-span-2 md:col-span-1">
            {plain ? <p className="text-lg font-bold text-ice">{site.event?.name}</p> : (
              <Link to="/#home" className="inline-block">
                <img src="/logo-footer.webp" alt="Beyond Virtual AI Summit" width={300} height={198} loading="lazy" decoding="async" className="h-20 w-auto" />
              </Link>
            )}
            <p className="mt-3 max-w-[16rem]">Organized by {plain ? name : event?.organizers ?? 'ABTalksOnAI × ABTech'}</p>
          </div>
          <FooterList title={summit ? 'Summit' : 'Explore'} links={plain ? links.filter(([, id]) => id !== 'home' && id !== 'contact').map(([text, id]) => [`/#${id}`, text]) : [['/#about', 'About'], ...(has('speakers') ? [['/#speakers', 'Guests']] : []), ...(has('agenda') ? [['/#agenda', 'Agenda']] : [])]} />
          <FooterList title="Attend" links={approved ? [[`/booking/${participant.id}`, 'My booking'], ...(has('rooms') ? [['/#rooms', 'Virtual rooms']] : [])] : [...(register ? [[register, 'Register']] : []), ...(has('rooms') ? [['/#rooms', 'Virtual rooms']] : []), ['/login', 'Log in']]} />
          <FooterList title="Help" links={[...(has('faqs') ? [['/#faqs', 'FAQs']] : []), ['/#contact', 'Contact']]} />
          <FooterList title="Policies" links={POLICIES} />
        </div>
      </footer>
      <PreviewBar />
    </div>
    </AdsProvider>
  );
}
