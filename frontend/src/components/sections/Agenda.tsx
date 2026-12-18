import { useEffect } from 'react';
import { useFetch } from '../../hooks/useFetch';
import type { Session } from '../../types';
import { shortDay, time, useZone, zoneName } from '../../utils/format';
import TimeZoneSelect from '../TimeZoneSelect';
import { AdSlot } from '../ads/AdView';
import { Async, Reveal, SectionHead } from '../ui';

export default function Agenda() {
  const { data, loading, error, reload, refresh } = useFetch<Session[]>('/agenda');
  const zone = useZone();
  useEffect(() => {
    const id = window.setInterval(() => { if (document.visibilityState !== 'hidden') refresh(); }, 60_000);
    return () => window.clearInterval(id);
  }, [refresh]);

  return (
    <section id="agenda" className="section">
      <div className="container-x">
        <SectionHead eyebrow="Agenda" title="The day at a glance" />
        <TimeZoneSelect className="mb-6" />
        <AdSlot placement="agenda" className="mb-8" />
        <Async loading={loading} error={error} retry={reload} empty={!data?.length} emptyText="The agenda will be published soon.">
          <ol className="relative border-l border-neon/30 pl-5 sm:pl-8">
            {data?.map((s) => (
              <li key={s._id} className="relative mb-5">
                <span aria-hidden className="absolute -left-[25px] top-7 h-2.5 w-2.5 rounded-full bg-neon sm:-left-[37px]" />
                <Reveal className="glass grid gap-3 p-5 md:grid-cols-[11rem_1fr]">
                  <div>
                    <p className="font-display font-semibold text-neon">{time(s.startTime, zone)} – {time(s.endTime, zone)}</p>
                    <p className="text-xs text-soft">{shortDay(s.startTime, zone)} · {zoneName(s.startTime, zone)}</p>
                  </div>
                  <div>
                    <p className="mb-1 text-xs uppercase tracking-widest text-soft">{s.category}</p>
                    <h3 className="text-lg font-semibold">{s.title}</h3>
                    {s.speakerId && <p className="text-sm text-soft">{s.speakerId.name} · {s.speakerId.designation}, {s.speakerId.organization}</p>}
                    {s.description && <p className="mt-2 text-sm text-soft">{s.description}</p>}
                    <p className="mt-2 text-xs text-neon/90">{s.roomId ? s.roomId.name : 'Main stage'}</p>
                  </div>
                </Reveal>
              </li>
            ))}
          </ol>
        </Async>
      </div>
    </section>
  );
}
