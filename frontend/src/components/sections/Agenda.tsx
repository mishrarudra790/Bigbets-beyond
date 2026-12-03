import { useState } from 'react';
import { useFetch } from '../../hooks/useFetch';
import type { Session } from '../../types';
import { IST, localZone, shortDay, time } from '../../utils/format';
import { Async, Reveal, SectionHead } from '../ui';

export default function Agenda() {
  const { data, loading, error, reload } = useFetch<Session[]>('/agenda');
  const [local, setLocal] = useState(false);
  const zone = local ? localZone : IST;

  return (
    <section id="agenda" className="border-t border-white/5 py-20">
      <div className="container-x">
        <SectionHead eyebrow="Agenda" title="The day at a glance" />
        <div className="mb-8 inline-flex flex-wrap gap-1 rounded-xl border border-white/10 p-1" role="group" aria-label="Timezone">
          {[[false, 'IST (India)'], [true, `My time (${localZone})`]].map(([value, text]) => (
            <button key={String(value)} aria-pressed={local === value} onClick={() => setLocal(value as boolean)} className={`min-h-[40px] rounded-lg px-4 text-sm ${local === value ? 'bg-gold font-semibold text-navy' : 'text-soft'}`}>
              {text}
            </button>
          ))}
        </div>
        <Async loading={loading} error={error} retry={reload} empty={!data?.length} emptyText="The agenda will be published soon.">
          <ol className="relative border-l border-gold/30 pl-5 sm:pl-8">
            {data?.map((s) => (
              <li key={s._id} className="relative mb-5">
                <span aria-hidden className="absolute -left-[25px] top-7 h-2.5 w-2.5 rounded-full bg-gold sm:-left-[37px]" />
                <Reveal className="glass grid gap-3 p-5 md:grid-cols-[11rem_1fr]">
                  <div>
                    <p className="font-display font-semibold text-gold">{time(s.startTime, zone)} – {time(s.endTime, zone)}</p>
                    <p className="text-xs text-white/45">{shortDay(s.startTime, zone)} · {local ? 'local time' : 'IST'}</p>
                  </div>
                  <div>
                    <p className="mb-1 text-xs uppercase tracking-widest text-white/45">{s.category}</p>
                    <h3 className="text-lg font-semibold">{s.title}</h3>
                    {s.speakerId && <p className="text-sm text-soft">{s.speakerId.name} · {s.speakerId.designation}, {s.speakerId.organization}</p>}
                    {s.description && <p className="mt-2 text-sm text-white/60">{s.description}</p>}
                    <p className="mt-2 text-xs text-gold/90">{s.roomId ? s.roomId.name : 'Main stage'}</p>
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
