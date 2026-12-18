import { ReactNode, useState } from 'react';
import { AdSlot, LogoSection } from '../components/ads/AdView';
import { Contact, Faqs } from '../components/sections/FaqContact';
import About from '../components/sections/About';
import Agenda from '../components/sections/Agenda';
import Featured from '../components/sections/Featured';
import Hero, { HeroConfig } from '../components/sections/Hero';
import { LobbyCards, LobbyProvider, LobbyTicker } from '../components/lobby/Lobby';
import MainStage from '../components/mainstage/MainStage';
import Rooms from '../components/sections/Rooms';
import Speakers from '../components/sections/Speakers';
import { get } from '../services/api';
import { usePoll } from '../components/virtual/shared';

interface HomepageConfig { hero: HeroConfig; sections: { key: string; visible: boolean }[] }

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

function BannerSection() {
  return <AdSlot placement="banner" className="container-x py-5 sm:py-6" />;
}

/** The homepage. The wording and the order of the sections come from the Super Admin's published settings. */
export default function Home() {
  const [config, setConfig] = useState<HomepageConfig | null>(null);
  usePoll(() => get<HomepageConfig>('/homepage').then(setConfig, () => undefined), 60_000);
  return (
    <LobbyProvider>
      {config ? <Hero config={config.hero} /> : <div className="min-h-[34rem]" aria-hidden />}
      {config?.sections.filter((s) => s.visible && SECTIONS[s.key]).map((s) => <div key={s.key}>{SECTIONS[s.key]()}</div>)}
    </LobbyProvider>
  );
}
