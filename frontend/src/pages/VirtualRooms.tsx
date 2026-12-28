import { useCallback, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import MainStage from '../components/virtual/MainStage';
import Networking from '../components/virtual/Networking';
import SectionGate from '../components/SectionGate';
import RoomBoard from '../components/virtual/RoomBoard';
import RoomSession from '../components/virtual/RoomSession';
import TimeZoneSelect from '../components/TimeZoneSelect';
import { Fancy } from '../components/ui';
import { EventPart, useShows } from '../context/SiteContext';

const TABS = [
  { key: 'main', label: 'Main Stage' },
  { key: 'qa', label: 'Live Expert Q&A' },
  { key: 'experts', label: 'Expert & Investor' },
  { key: 'startups', label: 'Startups' },
  { key: 'networking', label: 'Global Networking' },
] as const;
type Tab = (typeof TABS)[number]['key'];
const SECTION: Record<Tab, string> = { main: 'stage', qa: 'qa', experts: 'experts', startups: 'startups', networking: 'networking' };

export default function VirtualRooms() {
  const [params, setParams] = useSearchParams();
  const shows = useShows();
  const tabs = TABS.filter((t) => shows(SECTION[t.key] as EventPart));
  const raw = params.get('tab');
  const tab: Tab = TABS.some((t) => t.key === raw) ? (raw as Tab) : tabs[0]?.key ?? 'main';
  // While inside a small room the page shows that room. Choosing another tab unmounts it, which leaves the room.
  // Opened from a homepage card: show only that experience. The tab bar appears only on the full view.
  const showTabs = !raw || params.get('all') === '1';
  const current = TABS.find((t) => t.key === tab)!;
  const [room, setRoom] = useState<{ id: string; from: Tab } | null>(null);

  const go = useCallback((t: Tab) => { setRoom(null); setParams(showTabs ? { tab: t, all: '1' } : { tab: t }, { replace: false }); }, [setParams, showTabs]);

  return (
    <div className="container-x py-12 sm:py-20">
      <div className="mb-6">
        <p className="eyebrow">Virtual summit</p>
        <h1 className="h-display"><Fancy text={showTabs ? 'Main AI Room' : current.label} /></h1>
        <p className="mt-2 max-w-2xl text-soft">Watch the main stage, join small rooms with experts and investors, and meet the people shaping the future of AI. <Link to="/" className="text-neon underline">Back to the homepage</Link></p>
        <TimeZoneSelect className="mt-3" />
      </div>

      {showTabs && <div role="tablist" aria-label="Main AI Room sections" className="sticky top-[var(--header)] z-20 -mx-4 mb-8 flex gap-2 overflow-x-auto border-b border-line/60 bg-navy/90 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-2xl sm:border sm:px-3">
        {tabs.map((t) => (
          <button key={t.key} role="tab" id={`tab-${t.key}`} aria-selected={tab === t.key} aria-controls="room-panel" type="button" onClick={() => go(t.key)}
            className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition ${tab === t.key ? 'bg-electric text-white shadow-[0_6px_18px_-10px_rgba(32,87,166,0.7)]' : 'text-soft hover:bg-ice/[0.04] hover:text-ice'}`}>
            {t.label}
          </button>
        ))}
      </div>}

      <div id="room-panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
        <SectionGate key={tab} sectionKey={SECTION[tab]} needsName={tab !== 'networking'}>
        {room ? (
          <RoomSession key={room.id} roomId={room.id} onExit={(to) => { setRoom(null); setParams({ tab: to === 'stage' ? 'main' : room.from, ...(showTabs ? { all: '1' } : {}) }); }} />
        ) : tab === 'main' ? <MainStage />
          : tab === 'qa' ? <RoomBoard category="qa" onEnter={(id) => setRoom({ id, from: 'qa' })} />
          : tab === 'experts' ? <RoomBoard category="expert" onEnter={(id) => setRoom({ id, from: 'experts' })} />
          : tab === 'startups' ? <RoomBoard category="startup" onEnter={(id) => setRoom({ id, from: 'startups' })} />
          : <Networking />}
        </SectionGate>
      </div>
    </div>
  );
}
