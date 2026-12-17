import { useCallback, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import MainStage from '../components/virtual/MainStage';
import Networking from '../components/virtual/Networking';
import SectionGate from '../components/SectionGate';
import RoomBoard from '../components/virtual/RoomBoard';
import RoomSession from '../components/virtual/RoomSession';
import TimeZoneSelect from '../components/TimeZoneSelect';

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
  const raw = params.get('tab');
  const tab: Tab = TABS.some((t) => t.key === raw) ? (raw as Tab) : 'main';
  // While inside a small room the page shows that room. Choosing another tab unmounts it, which leaves the room.
  // Opened from a homepage card: show only that experience. The tab bar appears only on the full view.
  const showTabs = !raw || params.get('all') === '1';
  const current = TABS.find((t) => t.key === tab)!;
  const [room, setRoom] = useState<{ id: string; from: Tab } | null>(null);

  const go = useCallback((t: Tab) => { setRoom(null); setParams(showTabs ? { tab: t, all: '1' } : { tab: t }, { replace: false }); }, [setParams, showTabs]);

  return (
    <div className="container-x py-8 sm:py-10">
      <div className="mb-6">
        <p className="eyebrow">Virtual summit</p>
        <h1 className="h-section">{showTabs ? 'Main AI Room' : current.label}</h1>
        <p className="mt-2 max-w-2xl text-soft">Watch the main stage, join small rooms with experts and investors, and meet the people shaping the future of AI. <Link to="/" className="text-neon underline">Back to the homepage</Link></p>
        <TimeZoneSelect className="mt-3" />
      </div>

      {showTabs && <div role="tablist" aria-label="Main AI Room sections" className="sticky top-16 z-20 -mx-4 mb-8 flex gap-2 overflow-x-auto border-b border-white/10 bg-navy/90 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-2xl sm:border sm:px-3">
        {TABS.map((t) => (
          <button key={t.key} role="tab" id={`tab-${t.key}`} aria-selected={tab === t.key} aria-controls="room-panel" type="button" onClick={() => go(t.key)}
            className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition ${tab === t.key ? 'bg-gradient-to-r from-purple2 to-electric text-white shadow-[0_8px_22px_-10px_rgba(123,44,255,0.9)]' : 'text-soft hover:bg-white/5 hover:text-white'}`}>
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
