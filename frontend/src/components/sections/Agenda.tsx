import { useEffect } from 'react';
import { useFetch } from '../../hooks/useFetch';
import { useEvent } from '../../context/EventContext';
import type { Session } from '../../types';
import { day, shortDay, time, useZone, zoneName } from '../../utils/format';
import TimeZoneSelect from '../TimeZoneSelect';
import { AdSlot } from '../ads/AdView';
import { Async, SectionHead } from '../ui';

export default function Agenda() {
  const { data, loading, error, reload, refresh } = useFetch<Session[]>('/agenda');
  const { event } = useEvent();
  const zone = useZone();
  useEffect(() => {
    const id = window.setInterval(() => { if (document.visibilityState !== 'hidden') refresh(); }, 60_000);
    return () => window.clearInterval(id);
  }, [refresh]);

  return (
    <section id="agenda" className="section">
      <div className="container-x">
        <SectionHead eyebrow={event ? day(event.startTime, zone) : 'Agenda'} title="The day at a glance" />
        <div className="glass mb-8 flex flex-wrap items-center justify-between gap-x-10 gap-y-5 p-6 sm:p-8">
          <div>
            <p className="mb-2 text-xs uppercase tracking-[0.18em] text-neon">Event window</p>
            <p className="row-title">{event ? `${shortDay(event.startTime, zone)}, ${time(event.startTime, zone)} – ${time(event.endTime, zone)} ${zoneName(event.startTime, zone)}` : 'To be announced'}</p>
          </div>
          <TimeZoneSelect />
        </div>
        <AdSlot placement="agenda" className="mb-8" />
        <Async loading={loading} error={error} retry={reload} empty={!data?.length} emptyText="The agenda will be published soon.">
          <ol className="rows">
            {data?.map((s) => (
              <li key={s._id} className="grid gap-2 border-b border-[#b8d6ff30] py-7 md:grid-cols-[28%_1fr] md:gap-8">
                <div>
                  <p className="row-title text-neon">{time(s.startTime, zone)} – {time(s.endTime, zone)}</p>
                  <p className="mt-1 text-sm text-soft">{shortDay(s.startTime, zone)} · {zoneName(s.startTime, zone)}</p>
                </div>
                <div>
                  <h3 className="row-title">{s.title}</h3>
                  {s.speakerId && <p className="mt-1.5 text-ice">{s.speakerId.name} · <span className="text-soft">{s.speakerId.designation}, {s.speakerId.organization}</span></p>}
                  {s.description && <p className="mt-2 max-w-3xl text-soft">{s.description}</p>}
                  <p className="mt-3 text-sm text-neon">{[s.category, s.roomId ? s.roomId.name : 'Main stage'].filter(Boolean).join(' · ')}</p>
                </div>
              </li>
            ))}
          </ol>
        </Async>
      </div>
    </section>
  );
}
