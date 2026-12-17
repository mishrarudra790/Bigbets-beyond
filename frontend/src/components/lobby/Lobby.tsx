import { useState } from 'react';
import { get } from '../../services/api';
import { useAttendee, useJoinGate, usePoll } from '../virtual/shared';
import SectionCard from './SectionCard';
import Ticker from './Ticker';
import type { LobbyData } from './types';

/** The homepage event lobby. Published changes show up without a reload or redeployment. */
export default function Lobby() {
  const attendee = useAttendee();
  const gate = useJoinGate();
  const [data, setData] = useState<LobbyData | null>(null);
  usePoll(() => get<LobbyData>('/lobby', attendee ? { headers: attendee.headers } : {}).then(setData, () => undefined), 20_000, [attendee?.id]);

  // If the lobby cannot be loaded, the rest of the homepage is unaffected.
  if (!data) return null;
  const { stage, rooms, startup, price, news } = data;
  if (!stage && !rooms && !startup && !price && !news) return null;
  return (
    <section id="lobby" aria-label="Virtual event lobby" className="container-x scroll-mt-24 space-y-5 py-10 sm:py-14">
      {stage && <SectionCard kind="stage" section={stage} gate={gate} />}
      {(rooms || startup) && (
        <div className={`grid gap-5 ${rooms && startup ? 'md:grid-cols-2 lg:grid-cols-[minmax(0,65fr)_minmax(0,35fr)]' : ''}`}>
          {rooms && <SectionCard kind="rooms" section={rooms} gate={gate} />}
          {startup && <SectionCard kind="startup" section={startup} gate={gate} />}
        </div>
      )}
      {price && <SectionCard kind="price" section={price} gate={gate} />}
      {news && <Ticker {...news} />}
    </section>
  );
}
