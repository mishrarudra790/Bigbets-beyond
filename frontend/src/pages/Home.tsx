import { ReactNode, Suspense, lazy, useState } from 'react';
import { AdSlot, LogoSection } from '../components/ads/AdView';
import { Contact, Faqs } from '../components/sections/FaqContact';
import About from '../components/sections/About';
import Agenda from '../components/sections/Agenda';
import Featured from '../components/sections/Featured';
import Hero, { HeroConfig } from '../components/sections/Hero';
import NormalHero from '../components/sections/NormalHero';
import { LobbyCards, LobbyProvider, LobbyTicker } from '../components/lobby/Lobby';
import MainStage from '../components/mainstage/MainStage';
import Rooms from '../components/sections/Rooms';
import Speakers from '../components/sections/Speakers';
import { EventPart, Site, useShows, useSite } from '../context/SiteContext';
import { get } from '../services/api';
import { usePoll } from '../components/virtual/shared';
import VenueExperience from '../venue/VenueExperience';

const TempEventPage = lazy(() => import('./TempEvent')); // downloaded only while a temporary event is live

interface HomepageConfig { site?: Site; venue3d: boolean; hero: HeroConfig; sections: { key: string; visible: boolean }[] }

declare global { interface Window { __home?: Promise<HomepageConfig>; __started?: boolean } }
/** index.html has already asked once, before the scripts loaded: that answer is used first. */
const load = () => {
  const early = window.__home;
  delete window.__home;
  const ask = () => get<HomepageConfig>('/homepage');
  return early ? early.catch(ask) : ask();
};

const SECTIONS: Record<string, () => ReactNode> = {
  presenting: () => <LogoSection placement="presenting" title="Presenting & Diamond Partners" id="sponsors" />,
  stage: () => <MainStage />,
  banner: () => <BannerSection />,
  lobby: () => <LobbyCards />,
  ticker: () => <LobbyTicker />,
  partners: () => <LogoSection placement="partners" title="Official Partners" id="partners" />,
  featured: () => <Featured />,
  about: () => <About />,
  speakers: () => <Speakers />,
  agenda: () => <Agenda />,
  rooms: () => <Rooms />,
  faqs: () => <Faqs />,
  contact: () => <Contact />,
};

/** The sections that follow a switch in Event Mode; the others belong to the regular website. */
const PART: Record<string, EventPart> = { presenting: 'sponsorships', partners: 'sponsorships', stage: 'stage', banner: 'ads', ticker: 'ticker', speakers: 'speakers', agenda: 'agenda', rooms: 'networking' };

function BannerSection() {
  return <AdSlot placement="banner" className="container-x py-5 sm:py-6" />;
}

/** What "/" shows follows Event Mode: the summit, a temporary event, or the regular website on its own. */
export default function Home() {
  const { site, pending } = useSite();
  if (pending) return <div className="min-h-screen" aria-hidden />;
  if (site.mode === 'summit' && site.visibility?.homepage !== false) return <SummitHome />;
  const event = site.mode === 'event' && site.event?.visibility.homepage ? site.event : null;
  return (
    <>
      {event ? <Suspense fallback={<div className="min-h-screen" aria-hidden />}><TempEventPage event={event} /></Suspense> : <NormalHero />}
      {!event && <About />}
      <Contact />
    </>
  );
}

/** The summit's homepage. The wording and the order of the sections come from the Super Admin's published settings. */
function SummitHome() {
  const shows = useShows();
  const { accept } = useSite();
  const [config, setConfig] = useState<HomepageConfig | null>(null);
  const [failed, setFailed] = useState(false);
  usePoll(() => load().then((c) => { setConfig(c); if (c.site) accept(c.site); }, () => setFailed(true)), 60_000);
  // The Super Admin's switch. Until the server has answered, neither opening is shown.
  const venue = import.meta.env.VITE_VENUE !== 'off' && (config ? config.venue3d !== false : failed);
  return (
    <LobbyProvider>
      {/* VITE_VENUE=off keeps the 3D venue off whatever the admin switch says. */}
      {!shows('hero') ? <div id="home" /> : venue ? <VenueExperience config={config?.hero ?? null} fallback={config && <Hero config={config.hero} />} />
        : config ? <Hero config={config.hero} /> : <div className="min-h-screen" aria-hidden />}
      {config?.sections.filter((s) => s.visible && SECTIONS[s.key] && (!PART[s.key] || shows(PART[s.key]))).map((s) => <div key={s.key}>{SECTIONS[s.key]()}</div>)}
    </LobbyProvider>
  );
}
